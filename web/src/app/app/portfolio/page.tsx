import styles from "../home.module.css";

export const metadata = { title: "Portfolio · Paperframe" };

export default function Page() {
  return (
    <div className={styles.home}>
      <section>
        <h1 className={styles.title}>Portfolio</h1>
        <p className={styles.sub}>Add your holdings (ticker, shares, cost basis) to fill the frame&apos;s portfolio page.</p>
      </section>
      <section className={styles.device}>
        <p className={styles.deviceHelp}>This screen arrives in the next build.</p>
      </section>
    </div>
  );
}
