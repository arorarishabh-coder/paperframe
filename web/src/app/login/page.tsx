/* eslint-disable @next/next/no-img-element -- the frame preview is the exact panel PNG */
import Link from "next/link";
import { safeNext } from "@/lib/safe-next";
import { GoogleButton } from "./google-button";
import styles from "./login.module.css";

export const metadata = { title: "Sign in · Paperframe" };

const ERRORS: Record<string, string> = {
  callback: "Sign-in didn't finish. Try again.",
  denied: "Google sign-in was cancelled.",
  private: "This Paperframe is private. Ask its owner to add your Google account.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <main className={styles.page}>
      <div className={styles.frame} aria-hidden="true">
        <img src="/api/preview/home" alt="" width={800} height={480} />
      </div>
      <section className={styles.panel}>
        <h1 className={styles.title}>Paperframe</h1>
        <p className={styles.lede}>Set up your frame, add photos and holdings, and see every page before it reaches the glass.</p>
        <hr className="rule" />
        {error ? (
          <p className={styles.error} role="alert">
            {ERRORS[error] ?? ERRORS.callback}
          </p>
        ) : null}
        <GoogleButton next={safeNext(next)} />
        <p className={styles.fine}>
          Private: invited accounts only. Your data stays yours. <Link href="/privacy">Privacy policy</Link>
        </p>
      </section>
    </main>
  );
}
