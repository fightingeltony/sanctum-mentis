'use client'

// EXPERIMENT · View Transitions (CSS-Modernisierung Schritt 3, 3.7.26)
//
// Routen-Wechsel (Bibliothek → Tableau → Lectio …) bekommen einen kurzen
// Cross-Fade über die native View-Transitions-API, orchestriert von Reacts
// <ViewTransition>-Boundary (seit Next 16.3 ohne Flag; das frühere
// `experimental.viewTransition` gibt es nicht mehr).
//
// - Nur Routen-Wechsel – die Sternkarte behält ihre eigenen Übergänge,
//   innerhalb einer Seite animiert hier nichts.
// - prefers-reduced-motion: reduce → keine Transition (globals.css,
//   ::view-transition-Regeln).
// - Browser ohne View-Transitions-Support: normaler harter Wechsel.
//
// Rückbau: diesen Wrapper in src/app/layout.tsx durch {children}
// ersetzen. Keine weiteren Abhängigkeiten. Doku: README «View Transitions (Experiment)».

import * as React from 'react'

// Next aliasiert 'react' im App Router auf seine mitgelieferte Version, die
// <ViewTransition> exportiert; die stabilen React-Types (19.2) kennen den
// Export noch nicht – daher der Cast. Fehlt der Export zur Laufzeit
// (z. B. React-Version gewechselt), rendern wir die Children
// unverändert – kein Crash, nur kein Cross-Fade.
const ViewTransition = (React as unknown as {
  ViewTransition?: React.ComponentType<{ children: React.ReactNode }>
}).ViewTransition

export default function RouteViewTransition({ children }: { children: React.ReactNode }) {
  if (!ViewTransition) return <>{children}</>
  return <ViewTransition>{children}</ViewTransition>
}
