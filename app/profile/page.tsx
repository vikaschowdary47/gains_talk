import { redirect } from "next/navigation";
import { signInMethods } from "@/lib/accounts";
import { currentMember } from "@/lib/store";
import { Sidebar } from "@/components/ui";
import ProfileClient from "./ProfileClient";

export const dynamic = "force-dynamic";

/** The signed-in coach's own account: details, sign-in, reply style, team, log out, delete. */
export default async function ProfilePage() {
  const me = await currentMember();
  if (!me) redirect("/login?next=/profile");
  const methods = me.platformOwner ? { password: true, google: false } : await signInMethods(me.id);
  return (
    <main className="app plain has-nav narrow">
      <Sidebar />
      <ProfileClient
        name={me.name}
        email={me.email}
        emailVerified={me.emailVerified}
        isAdmin={me.teamRole === "admin"}
        isOwner={me.platformOwner}
        hasPassword={methods.password}
        hasGoogle={methods.google}
        memberSince={new Date(me.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })}
      />
    </main>
  );
}
