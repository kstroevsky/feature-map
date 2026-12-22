import { useState } from "react";
import { createRoot } from "react-dom/client";
import styles from "../ui/development.module.css";

const VIEWS = [
  "workspace",
  "features",
  "table",
  "overview",
  "graph",
  "roadmap",
  "flows",
  "decisions",
  "boards",
  "reference",
];

function Development() {
  const [view, setView] = useState("workspace");
  const [revision, setRevision] = useState(0);

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <strong>Feature Map</strong>
        <span className={styles.subtle}>Development preview</span>
        <label className={styles.controls}>
          View
          <select
            value={view}
            onChange={(event) => setView(event.currentTarget.value)}
          >
            {VIEWS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setRevision((value) => value + 1)}>
          Reload preview
        </button>
        <a href={`/legacy/index.html#${view}`} target="_blank" rel="noreferrer">
          Open full page ↗
        </a>
      </header>
      <iframe
        key={revision}
        className={styles.frame}
        title="Feature Map legacy compatibility preview"
        src={`/legacy/index.html#${view}`}
      />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Development />);
