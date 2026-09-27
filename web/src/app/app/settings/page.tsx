import styles from "../home.module.css";

export const metadata = { title: "Settings · Paperframe" };

export default function Page() {
  return (
    <div className={styles.home}>
      <section>
        <h1 className={styles.title}>Settings</h1>
        <p className={styles.sub}>Location, units, page order and timing, quiet hours, caption style, news sources, and your frame and account.</p>
      </section>
      <section className={styles.device}>
        <p className={styles.deviceHelp}>This screen arrives in the next build.</p>
      </section>
    </div>
  );
}
