import styles from "../home.module.css";

export const metadata = { title: "News · Paperframe" };

export default function Page() {
  return (
    <div className={styles.home}>
      <section>
        <h1 className={styles.title}>News</h1>
        <p className={styles.sub}>Browse the latest stories and open a longer summary of any of them.</p>
      </section>
      <section className={styles.device}>
        <p className={styles.deviceHelp}>This screen arrives in the next build.</p>
      </section>
    </div>
  );
}
