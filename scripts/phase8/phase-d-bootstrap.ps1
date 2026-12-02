# ============================================================
# NABTA Phase D bootstrap — single persistent PowerShell 5.1 session
#
# Run in a normal PowerShell window:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -Command ". 'C:\<path>\phase-d-bootstrap.ps1'"
#
# Resets the five synthetic passwords only when the in-session
# credentials are absent or no longer valid. Never prints secrets.
# ============================================================

$ErrorActionPreference = "Stop"
$script:BootstrapStatus = "NOT_STARTED"
$script:FailureOperation = "none"
$script:FailureEmail = ""
$script:FailureHttpStatus = "n/a"

function Get-HttpStatus($errorRecord) {
    try {
        if ($null -ne $errorRecord.Exception.Response) {
            return [int]$errorRecord.Exception.Response.StatusCode
        }
    }
    catch { }
    return "unavailable"
}

try {
    $env:PATH = "$env:USERPROFILE\scoop\shims;$env:PATH"
    $env:SUPABASE_TELEMETRY_DISABLED = "1"

    $root = "C:\Users\gamex\AppData\Local\Temp\nabta-phase8-a-20261128"
    $container = "supabase_db_nabta_phase8_a_20261128"
    $expectedProject = "nabta_phase8_a_20261128"
    $expectedApi = "http://127.0.0.1:55321"

    $script:FailureOperation = "target_verification"
    $labels = (docker inspect --format '{{json .Config.Labels}}' $container | ConvertFrom-Json)
    if ($labels.'com.supabase.cli.project' -ne $expectedProject) {
        throw "Wrong project identity"
    }

    $previousErrorAction = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $supabaseStatus = supabase status --workdir $root -o env 2>&1
    }
    finally {
        $ErrorActionPreference = $previousErrorAction
    }

    $script:FailureOperation = "credential_loading"
    $apiLine    = $supabaseStatus | Where-Object { $_ -match '^API_URL=' } | Select-Object -First 1
    $secretLine = $supabaseStatus | Where-Object { $_ -match '^SECRET_KEY=' } | Select-Object -First 1
    $anonLine   = $supabaseStatus | Where-Object { $_ -match '^PUBLISHABLE_KEY=' } | Select-Object -First 1
    if (-not $apiLine -or -not $secretLine -or -not $anonLine) {
        throw "Cannot read isolated API credentials"
    }

    $api    = (($apiLine -replace '^API_URL=', '').Trim('"')).Trim()
    $secret = (($secretLine -replace '^SECRET_KEY=', '').Trim('"')).Trim()
    $anon   = (($anonLine -replace '^PUBLISHABLE_KEY=', '').Trim('"')).Trim()
    if ($api -ne $expectedApi) { throw "Wrong API endpoint" }

    $expected = [ordered]@{
        "teacher.a@example.invalid" = "cdc6ac54-a1aa-42d7-aa8e-e0c90b6c1527"
        "teacher.b@example.invalid" = "0061b456-efe1-43ab-86c4-dbb8b7deebde"
        "student.a@example.invalid" = "feb6bd14-14bd-43dd-b924-55e4e12b6c7b"
        "student.b@example.invalid" = "280d4b31-2bc4-4353-b054-2ba74d80e6f4"
        "student.c@example.invalid" = "39730faa-a260-4a3f-b64f-c576eab7ce49"
    }

    $adminHeaders = @{
        apikey        = $secret
        Authorization = "Bearer $secret"
    }

    $script:FailureOperation = "auth_user_lookup"
    $usersResponse = Invoke-RestMethod -Method Get -Uri "$api/auth/v1/admin/users" -Headers $adminHeaders
    $users = @($usersResponse.users)
    if ($users.Count -ne 5) { throw "Expected exactly 5 Auth users" }

    $actual = @{}
    $seenIds = @{}
    foreach ($u in $users) {
        if (-not $u.email -or -not $u.id) { throw "Malformed Auth user record" }
        if ($actual.ContainsKey($u.email)) { throw "Duplicate Auth email" }
        if ($seenIds.ContainsKey($u.id)) { throw "Duplicate Auth ID" }
        $actual[$u.email] = $u.id
        $seenIds[$u.id] = $true
    }

    $script:FailureOperation = "account_identity"
    foreach ($email in $expected.Keys) {
        if (-not $actual.ContainsKey($email)) { throw "Missing expected account" }
        if ($actual[$email] -ne $expected[$email]) { throw "Account ID mismatch" }
    }
    foreach ($email in $actual.Keys) {
        if (-not $expected.Contains($email)) { throw "Unexpected account" }
    }

    function Test-UserLogin([string]$email, [string]$password) {
        try {
            $body = @{ email = $email; password = $password } | ConvertTo-Json -Depth 2
            $session = Invoke-RestMethod -Method Post `
                -Uri "$api/auth/v1/token?grant_type=password" `
                -Headers @{ apikey = $anon } -ContentType "application/json" -Body $body
            if ([string]::IsNullOrWhiteSpace([string]$session.access_token) -or
                [string]::IsNullOrWhiteSpace([string]$session.refresh_token)) {
                return $null
            }
            return $session
        }
        catch {
            return $null
        }
        finally {
            $body = $null
        }
    }

    $reuseExisting = $false
    if ($null -ne $global:NabtaPhaseDPasswords) {
        $reuseExisting = $true
        $script:FailureOperation = "existing_credential_validation"
        foreach ($email in $expected.Keys) {
            $script:FailureEmail = $email
            $script:FailureHttpStatus = "n/a"
            if (-not $global:NabtaPhaseDPasswords.ContainsKey($email)) {
                $reuseExisting = $false
                break
            }
            $testSession = Test-UserLogin $email $global:NabtaPhaseDPasswords[$email]
            if ($null -eq $testSession) {
                $reuseExisting = $false
                $testSession = $null
                break
            }
            $testSession = $null
        }
    }

    if (-not $reuseExisting) {
        # Existing credentials are absent or invalid: reset all five once.
        $script:FailureOperation = "password_generation"
        $script:Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            function Get-SecureIndex([int]$max) {
                $bytes = New-Object byte[] 1
                $limit = 256 - (256 % $max)
                do {
                    $script:Rng.GetBytes($bytes)
                    $value = [int]$bytes[0]
                } while ($value -ge $limit)
                return $value % $max
            }

            function New-StrongPassword {
                $upper  = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
                $lower  = "abcdefghijklmnopqrstuvwxyz"
                $digits = "0123456789"
                $all    = $upper + $lower + $digits
                $chars = New-Object char[] 24
                $chars[0] = $upper[(Get-SecureIndex $upper.Length)]
                $chars[1] = $lower[(Get-SecureIndex $lower.Length)]
                $chars[2] = $digits[(Get-SecureIndex $digits.Length)]
                for ($i = 3; $i -lt 24; $i++) {
                    $chars[$i] = $all[(Get-SecureIndex $all.Length)]
                }
                for ($i = 23; $i -gt 0; $i--) {
                    $j = Get-SecureIndex ($i + 1)
                    $tmp = $chars[$i]
                    $chars[$i] = $chars[$j]
                    $chars[$j] = $tmp
                }
                return -join $chars
            }

            $passwords = @{}
            foreach ($email in $expected.Keys) { $passwords[$email] = New-StrongPassword }
        }
        finally {
            $script:Rng.Dispose()
            $script:Rng = $null
        }

        $accountStatus = [ordered]@{}
        foreach ($email in $expected.Keys) {
            $accountStatus[$email] = [pscustomobject]@{
                UpdateStatus = "NOT_UPDATED"
                VerificationStatus = "NOT_ATTEMPTED"
            }
        }

        $global:NabtaPhaseDPasswords = $passwords
        $global:NabtaPhaseDUserIds = $expected
        $global:NabtaPhaseDAccountStatus = $accountStatus

        foreach ($email in $expected.Keys) {
            $id = $expected[$email]
            $script:FailureEmail = $email
            $script:FailureHttpStatus = "n/a"
            $script:FailureOperation = "password_update"
            $body = @{ password = $passwords[$email] } | ConvertTo-Json -Depth 2
            try {
                $null = Invoke-RestMethod -Method Put `
                    -Uri "$api/auth/v1/admin/users/$id" `
                    -Headers $adminHeaders -ContentType "application/json" -Body $body
                $accountStatus[$email].UpdateStatus = "UPDATED"
            }
            catch {
                $accountStatus[$email].UpdateStatus = "FAILED"
                $script:FailureHttpStatus = Get-HttpStatus $_
                throw "Password update failed"
            }
            finally {
                $body = $null
            }
        }
    }
    else {
        $script:FailureOperation = "existing_credentials_reused"
        $accountStatus = $global:NabtaPhaseDAccountStatus
        foreach ($email in $expected.Keys) {
            $accountStatus[$email].UpdateStatus = "UPDATED"
            $accountStatus[$email].VerificationStatus = "NOT_ATTEMPTED"
        }
    }

    # Verify all passwords and capture sessions in one pass.
    $script:FailureOperation = "password_verification"
    $sessions = @{}
    foreach ($email in $expected.Keys) {
        $script:FailureEmail = $email
        $script:FailureHttpStatus = "n/a"
        $session = Test-UserLogin $email $global:NabtaPhaseDPasswords[$email]
        if ($null -eq $session) {
            $global:NabtaPhaseDAccountStatus[$email].VerificationStatus = "FAILED"
            throw "Password verification failed"
        }
        $sessions[$email] = $session
        $global:NabtaPhaseDAccountStatus[$email].VerificationStatus = "VERIFIED"
    }

    $global:NabtaPhaseDSessions = $sessions
    $global:NabtaPhaseDApiUrl = $api
    $global:NabtaPhaseDApiKey = $anon
    $script:BootstrapStatus = "PASSED"

    Write-Output "PHASE D BOOTSTRAP PASSED: 5 accounts ready; credentials and sessions retained in this PowerShell process."
    Write-Output "Run the Phase D test script in this same window."
}
catch {
    $script:BootstrapStatus = "FAILED"
    Write-Output "PHASE D BOOTSTRAP FAILED."
    Write-Output "Failed operation: $($script:FailureOperation)"
    if ($script:FailureEmail) { Write-Output "Account: $($script:FailureEmail)" }
    Write-Output "HTTP status: $($script:FailureHttpStatus)"

    if ($null -ne $global:NabtaPhaseDAccountStatus) {
        foreach ($email in $global:NabtaPhaseDAccountStatus.Keys) {
            $s = $global:NabtaPhaseDAccountStatus[$email]
            Write-Output "  $email | update=$($s.UpdateStatus) | verification=$($s.VerificationStatus)"
        }
    }
    Write-Output "No cleanup, account deletion, SQL repair or rollback attempted."
    throw "Phase D bootstrap failed. Review diagnostics above."
}
