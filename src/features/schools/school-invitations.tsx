import type { SupabaseClient } from "@supabase/supabase-js";

import { respondSchoolInvitation } from "@/app/actions/school-admin";

type Invitation = { invitation_id: string; school_name: string; school_role: string; class_name: string | null };

/** Pending school invitations for the signed-in person. Renders nothing when there are none. */
export async function SchoolInvitations({ supabase }: { supabase: SupabaseClient }) {
  const { data } = await supabase.rpc("my_school_invitations");
  const invitations = (data ?? []) as Invitation[];
  if (invitations.length === 0) return null;

  return (
    <ul className="mt-5 space-y-3">
      {invitations.map((invitation) => (
        <li className="rounded-xl border border-lime-400/60 bg-lime-50 p-4" key={invitation.invitation_id}>
          <p className="text-sm font-semibold text-forest-900">{invitation.school_name} invited you to join</p>
          <p className="mt-1 text-sm text-forest-900/80">
            {invitation.class_name ? `You will join the class ${invitation.class_name}. ` : ""}
            School staff will see the work you do in school classes.
          </p>
          <form action={respondSchoolInvitation} className="mt-3 flex flex-wrap gap-2">
            <input name="invitationId" type="hidden" value={invitation.invitation_id} />
            <button className="min-h-11 rounded-full bg-plant-600 px-5 text-sm font-semibold text-white hover:bg-plant-700" name="answer" type="submit" value="accept">
              Join school
            </button>
            <button className="min-h-11 rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink-soft" name="answer" type="submit" value="decline">
              Decline
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
