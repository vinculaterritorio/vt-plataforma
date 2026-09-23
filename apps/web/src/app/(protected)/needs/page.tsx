"use client";

import React from "react";
import { PageHeader, NavItem } from "@vt/ui";
import styles from "./page.module.css";

export default function NeedsPage() {
  const [search, setSearch] = React.useState("");
  const needs: any[] = [];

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
        <NavItem href="/needs" current>Todas</NavItem>
        <NavItem href="/needs?status=draft">Borrador</NavItem>
        <NavItem href="/needs?status=submitted">Enviada</NavItem>
      </nav>

      <div className={styles.list}>
        {needs.length === 0 ? (
          <p>No hay necesidades</p>
        ) : (
          <ul>
            {needs.map((need: any) => (
              <li key={need.id}><a href={`/needs/${need.id}`}>{need.title}</a></li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
