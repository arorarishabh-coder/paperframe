import styles from "../home.module.css";

export const metadata = { title: "Photos · Paperframe" };

export default function Page() {
  return (
    <div className={styles.home}>
      <section>
        <h1 className={styles.title}>Photos</h1>
        <p className={styles.sub}>Upload photos from your phone, reorder them, pin one, and edit or lock each caption.</p>
      </section>
      <section className={styles.device}>
        <p className={styles.deviceHelp}>This screen arrives in the next build.</p>
      </section>
    </div>
  );
}
