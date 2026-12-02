# ============================================================
# NABTA Phase D authenticated read-only checks
#
# Run in the SAME persistent PowerShell window after:
#   . 'C:\<path>\phase-d-bootstrap.ps1'
# Then:
#   . 'C:\<path>\phase-d-tests.ps1'
#
# No writes. No SQL. No password/token output.
# ============================================================

$ErrorActionPreference = "Stop"
$script:PhaseDStatus = "NOT_STARTED"
$script:FailedCheck = "none"
$script:RestOperation = "none"
$script:FailureHttpStatus = "n/a"
$script:FailureApiCode = "none"
$script:FailureApiMessage = "none"

try {
    if ($null -eq $global:NabtaPhaseDSessions -or
        $null -eq $global:NabtaPhaseDPasswords -or
        $null -eq $global:NabtaPhaseDApiUrl -or
        $null -eq $global:NabtaPhaseDApiKey) {
        throw "Phase D bootstrap has not run in this PowerShell session."
    }

    $api = $global:NabtaPhaseDApiUrl
    $key = $global:NabtaPhaseDApiKey
    $sessions = $global:NabtaPhaseDSessions
    $ids = $global:NabtaPhaseDUserIds

    function Assert-Equal($actual, $expected, $label) {
        if ($actual -ne $expected) {
            $script:FailedCheck = $label
            throw "$label expected [$expected], got [$actual]"
        }
    }

    function Assert-Set($actual, $expected, $label) {
        $a = @($actual | Sort-Object) -join '|'
        $e = @($expected | Sort-Object) -join '|'
        if ($a -ne $e) {
            $script:FailedCheck = $label
            throw "$label set mismatch"
        }
    }

    function Get-RestRows([string]$email, [string]$pathAndQuery) {
        $script:RestOperation = $pathAndQuery
        $script:FailureHttpStatus = "n/a"
        $script:FailureApiCode = "none"
        $script:FailureApiMessage = "none"

        if (-not $sessions.ContainsKey($email)) {
            $script:FailedCheck = $pathAndQuery
            throw "No session for $email"
        }
        $token = $sessions[$email].access_token
        if ([string]::IsNullOrWhiteSpace([string]$token)) {
            $script:FailedCheck = $pathAndQuery
            throw "Empty session token"
        }
        $headers = @{
            apikey = $key
            Authorization = "Bearer $token"
        }

        try {
            $result = Invoke-RestMethod -Method Get -Uri "$api/rest/v1/$pathAndQuery" -Headers $headers
            return ,@($result | Where-Object { $null -ne $_ })
        }
        catch {
            $script:FailedCheck = $pathAndQuery
            try { $script:FailureHttpStatus = [int]$_.Exception.Response.StatusCode } catch { $script:FailureHttpStatus = "unavailable" }
            try {
                $errorBody = $_.ErrorDetails.Message
                if ($errorBody) {
                    $parsed = $errorBody | ConvertFrom-Json
                    if ($parsed.code) { $script:FailureApiCode = [string]$parsed.code }
                    if ($parsed.message) {
                        $text = ([string]$parsed.message) -replace '[\r\n]+', ' '
                        $script:FailureApiMessage = $text.Substring(0, [Math]::Min(160, $text.Length))
                    }
                }
            }
            catch {
                $script:FailureApiCode = "unparsed"
                $script:FailureApiMessage = "sanitized-unavailable"
            }
            throw
        }
    }

    # 1. All five sessions exist.
    Assert-Equal $sessions.Count 5 "session count"
    foreach ($email in $ids.Keys) {
        if (-not $sessions.ContainsKey($email)) { throw "Missing session for $email" }
    }

    # 2. Session identity matches the expected Auth UUID.
    foreach ($email in $ids.Keys) {
        $sessionUserId = $sessions[$email].user.id
        if ([string]::IsNullOrWhiteSpace([string]$sessionUserId) -or
            $sessionUserId -ne $ids[$email]) {
            $script:FailedCheck = "session identity for $email"
            throw "Session identity mismatch for $email"
        }
    }

    # 3. Own profile role.
    $expectedRoles = @{
        "teacher.a@example.invalid" = "teacher"
        "teacher.b@example.invalid" = "teacher"
        "student.a@example.invalid" = "student"
        "student.b@example.invalid" = "student"
        "student.c@example.invalid" = "student"
    }
    foreach ($email in $ids.Keys) {
        $rows = Get-RestRows $email "profiles?select=id,role&id=eq.$($ids[$email])"
        Assert-Equal $rows.Count 1 "profile rows for $email"
        Assert-Equal $rows[0].role $expectedRoles[$email] "profile role for $email"
    }

    # 3. Wallet isolation: each user sees only their own zero wallet.
    foreach ($email in $ids.Keys) {
        $rows = Get-RestRows $email "student_wallets?select=student_id,wallet_xp"
        Assert-Equal $rows.Count 1 "wallet rows for $email"
        Assert-Equal $rows[0].student_id $ids[$email] "wallet owner for $email"
        Assert-Equal ([int]$rows[0].wallet_xp) 0 "wallet balance for $email"
    }

    # 4. Empty transaction history. Cross-student isolation remains NOT VERIFIED.
    foreach ($email in $ids.Keys) {
        $rows = Get-RestRows $email "wallet_transactions?select=id"
        Assert-Equal $rows.Count 0 "empty transaction history for $email"
    }

    # 5. Empty inventory. Cross-student isolation remains NOT VERIFIED.
    foreach ($email in $ids.Keys) {
        $rows = Get-RestRows $email "student_inventory?select=item_id"
        Assert-Equal $rows.Count 0 "empty inventory for $email"
    }

    Write-Output "TRANSACTION HISTORY ISOLATION: NOT VERIFIED - no transaction rows exist; only empty-state reads checked."
    Write-Output "INVENTORY ISOLATION: NOT VERIFIED - no inventory rows exist; only empty-state reads checked."

    # 6. Classroom shop status is membership-scoped.
    $aStatus = Get-RestRows "student.a@example.invalid" "classroom_shop_status?select=classroom_id,shop_enabled"
    Assert-Equal $aStatus.Count 1 "Student A status rows"
    Assert-Equal $aStatus[0].classroom_id "b1000000-0000-4000-8000-000000000001" "Student A classroom"
    Assert-Equal $aStatus[0].shop_enabled $true "Student A shop enabled"

    $cStatus = Get-RestRows "student.c@example.invalid" "classroom_shop_status?select=classroom_id,shop_enabled"
    Assert-Equal $cStatus.Count 1 "Student C status rows"
    Assert-Equal $cStatus[0].classroom_id "b1000000-0000-4000-8000-000000000002" "Student C classroom"
    Assert-Equal $cStatus[0].shop_enabled $false "Student C shop disabled"

    foreach ($email in @("student.a@example.invalid","student.b@example.invalid","student.c@example.invalid")) {
        $rows = Get-RestRows $email "classroom_shop_status?select=classroom_id"
        foreach ($row in $rows) {
            if ($row.classroom_id -eq "b1000000-0000-4000-8000-000000000002" -and $email -ne "student.c@example.invalid") {
                throw "$email can see Classroom B status"
            }
            if ($row.classroom_id -eq "b1000000-0000-4000-8000-000000000001" -and $email -eq "student.c@example.invalid") {
                throw "Student C can see Classroom A status"
            }
        }
    }

    # 7. Teacher settings are owner-scoped.
    $aSettings = Get-RestRows "teacher.a@example.invalid" "classroom_shop_settings?select=classroom_id,shop_enabled"
    Assert-Equal $aSettings.Count 1 "Teacher A settings rows"
    Assert-Equal $aSettings[0].classroom_id "b1000000-0000-4000-8000-000000000001" "Teacher A classroom"
    Assert-Equal $aSettings[0].shop_enabled $true "Teacher A settings"

    $bSettings = Get-RestRows "teacher.b@example.invalid" "classroom_shop_settings?select=classroom_id,shop_enabled"
    Assert-Equal $bSettings.Count 1 "Teacher B settings rows"
    Assert-Equal $bSettings[0].classroom_id "b1000000-0000-4000-8000-000000000002" "Teacher B classroom"
    Assert-Equal $bSettings[0].shop_enabled $false "Teacher B settings"

    foreach ($email in @("student.a@example.invalid","student.b@example.invalid","student.c@example.invalid")) {
        $rows = Get-RestRows $email "classroom_shop_settings?select=classroom_id"
        Assert-Equal $rows.Count 0 "student settings visibility for $email"
    }

    # 8. Student membership isolation.
    $memberships = Get-RestRows "student.a@example.invalid" "classroom_memberships?select=classroom_id,student_id"
    Assert-Equal $memberships.Count 1 "Student A membership rows"
    Assert-Equal $memberships[0].classroom_id "b1000000-0000-4000-8000-000000000001" "Student A classroom membership"

    $memberships = Get-RestRows "student.b@example.invalid" "classroom_memberships?select=classroom_id,student_id"
    Assert-Equal $memberships.Count 1 "Student B membership rows"
    Assert-Equal $memberships[0].classroom_id "b1000000-0000-4000-8000-000000000001" "Student B classroom membership"
    Assert-Equal $memberships[0].student_id $ids["student.b@example.invalid"] "Student B membership identity"

    $memberships = Get-RestRows "student.c@example.invalid" "classroom_memberships?select=classroom_id,student_id"
    Assert-Equal $memberships.Count 1 "Student C membership rows"
    Assert-Equal $memberships[0].classroom_id "b1000000-0000-4000-8000-000000000002" "Student C classroom membership"

    $script:PhaseDStatus = "PASSED"
    Write-Output "PHASE D READ-ONLY CHECKS PASSED: sessions, roles, wallets, empty history, empty inventory, shop status, settings and membership isolation. Transaction and inventory isolation remain NOT VERIFIED."
}
catch {
    $script:PhaseDStatus = "FAILED"
    Write-Output "PHASE D READ-ONLY CHECKS FAILED."
    Write-Output "Failed check: $($script:FailedCheck)"
    Write-Output "HTTP status: $($script:FailureHttpStatus)"
    Write-Output "API code: $($script:FailureApiCode)"
    Write-Output "API message: $($script:FailureApiMessage)"
    Write-Output "Reason category: authentication, authorization or assertion failure. No raw response body printed."
    Write-Output "No writes, cleanup, repair or rollback attempted."
    throw "Phase D read-only checks failed. Review diagnostics above."
}
