"use client";

import React from "react";
import { PageHeader, AiPanel, Button } from "@vt/ui";
import styles from "./page.module.css";

interface Need {
  id: string;
  title: string;
  description: string;
  organizationId: string;
}

export default function NeedDetailPage({ params }: { params: { id: string } }) {
  const [need, setNeed] = React.useState<Need | null>(null);
  const [applying, setApplying] = React.useState(false);
  const [aiSuggestion, setAiSuggestion] = React.useState("");

  React.useEffect(() => {
    const fetchNeed = async () => {
      const response = await fetch(`/api/v1/needs/${params.id}`, {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        setNeed(data);
        // Get AI suggestion
        const aiResponse = await fetch(`/api/v1/needs/${params.id}/structure-with-ai`, {
          credentials: "include",
        });
        if (aiResponse.ok) {
          const { suggestion } = await aiResponse.json();
          setAiSuggestion(suggestion);
        }
      }
    };
    fetchNeed();
  }, [params.id]);

  const handleApply = async (finalText: string, wasEdited: boolean) => {
    if (!need) return;
    setApplying(true);
    const response = await fetch(`/api/v1/needs/${need.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: finalText,
        aiApplied: true,
        aiEdited: wasEdited,
      }),
      credentials: "include",
    });
    if (response.ok) {
      setNeed({ ...need, description: finalText });
    }
    setApplying(false);
  };

  if (!need) return <div>Cargando...</div>;

  return (
    <>
      <PageHeader title={need.title} visibility="organization">
        <Button>Enviar</Button>
      </PageHeader>

      <div className={styles.content}>
        <AiPanel
          originalText={need.description}
          suggestedText={aiSuggestion}
          onApply={handleApply}
          loading={applying}
          label="Mejora de estructura"
        />
      </div>
    </>
  );
}
