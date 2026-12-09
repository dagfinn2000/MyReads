import { authOrUnavailable } from "@/lib/database-health";

/** Result shape shared by every form-backed server action. */
export interface ActionState {
  error?: string;
  success?: boolean;
  /** Set by updateReading when the save marked the book as read, so the
   *  reading card can celebrate. */
  finished?: boolean;
  /** Set by createBook when the reader chose "Add and add another": the
   *  form stays on the add page and says what was added. */
  added?: { id: string; title: string };
}

/** All actions require a session; returns the user id or throws. A session
 *  the database couldn't check throws DatabaseUnavailableError, which the
 *  page reports as that rather than as being signed out. */
export async function requireUserId(): Promise<string> {
  const session = await authOrUnavailable();
  if (!session?.user?.id) throw new Error("Not authenticated");
  return session.user.id;
}
