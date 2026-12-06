import { AuthError, requireUser } from "@/lib/auth";
import { GlobalProvider } from "@/lib/context/GlobalContext";
import { getMe } from "@/lib/store/profile";
import { unreadCount } from "@/lib/store/alerts";
import type { MeDTO } from "@/lib/types";
import SiteHeader from "./SiteHeader";

/** Lee la sesión (y el usuario, de la base) y la pone en el GlobalContext. */
export default async function Session({ children }: { children: React.ReactNode }) {
  let me: MeDTO | null = null;
  let unread = 0;
  try {
    const caller = await requireUser();
    me = await getMe(caller);
    if (caller.role === "user") unread = await unreadCount(caller.userId);
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
  }
  return (
    <GlobalProvider me={me}>
      <SiteHeader me={me} unread={unread} />
      {children}
    </GlobalProvider>
  );
}
