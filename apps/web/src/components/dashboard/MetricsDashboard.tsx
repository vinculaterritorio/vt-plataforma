"use client";

import React from "react";
import styles from "./MetricsDashboard.module.css";

interface Metrics {
  total_needs: number;
  total_challenges: number;
  total_users: number;
  average_resolution_time: number;
}

export const MetricsDashboard: React.FC<{ metrics: Metrics }> = ({ metrics }) => {
  return (
    <div className={styles.dashboard}>
      <h2>Métricas M10</h2>
      <div className={styles.grid}>
        <div className={styles.card}>
          <div className={styles.value}>{metrics.total_needs}</div>
          <div className={styles.label}>Necesidades</div>
        </div>
        <div className={styles.card}>
          <div className={styles.value}>{metrics.total_challenges}</div>
          <div className={styles.label}>Desafíos</div>
        </div>
        <div className={styles.card}>
          <div className={styles.value}>{metrics.total_users}</div>
          <div className={styles.label}>Usuarios</div>
        </div>
        <div className={styles.card}>
          <div className={styles.value}>{metrics.average_resolution_time} d</div>
          <div className={styles.label}>Promedio resolución</div>
        </div>
      </div>
    </div>
  );
};
