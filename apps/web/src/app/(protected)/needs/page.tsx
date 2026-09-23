"use client";

import React from "react";
import { PageHeader, NavItem } from "@vt/ui";
import styles from "./page.module.css";

interface Need {
  id: string;
  title: string;
  status: "draft" | "submitted" | "closed";
  organizationId: string;
  createdAt: string;
}

export default function NeedsPage() {
  const [needs, setNeeds] = React.useState<Need[]>([]);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const fetchNeeds = async () => {
      try {
        const params = new URLSearchParams();
        if (search) params.append("q", search);
        if (status) params.append("status", status);

        const response = await fetch(`/api/v1/needs?${params}`, {
          credentials: "include",
        });
        if (response.ok) {
          setNeeds(await response.json());
        }
      } catch (error) {
        console.error("Failed to fetch needs:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchNeeds();
  }, [search, status]);

  return (
    <>
      <PageHeader
        title="Necesidades"
        visibility="organization"
        actions={<button className={styles.newButton}>+ Nueva</button>}
      >
        <input
          type="text"
          placeholder="Buscar..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={styles.search}
        />
      </PageHeader>

      <nav className={styles.nav}>
        <NavItem href="/needs" current={!status}>Todas</NavItem>
        <NavItem href="/needs" current={status === "draft"} onClick={() => setStatus("draft")}>Borrador</NavItem>
        <NavItem href="/needs" current={status === "submitted"} onClick={() => setStatus("submitted")}>Enviada</NavItem>
      </nav>

      <div className={styles.list}>
        {loading && <p>Cargando...</p>}
        {!loading && needs.length === 0 && <p>No hay necesidades</p>}
        {needs.map((need) => (
          <div key={need.id} className={styles.item}>
            <a href={`/needs/${need.id}`}>{need.title}</a>
            <span className={styles.status}>{need.status}</span>
          </div>
        ))}
      </div>
    </>
  );
}
