import { redirect } from "next/navigation";

// Middleware sends signed-out visitors from /app to /login.
export default function Root() {
  redirect("/app");
}
