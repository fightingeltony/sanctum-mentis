'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import type { Lectio, LectioNarrative, TopicData } from '@/lib/types'

// --voice per Stimme (Schul-Farben aus dem Design-Handoff)
const VOICE_COLORS: Record<string, string> = {
  // das-selbst
  vedanta:     'oklch(0.48 0.13 55)',
  buddhismus:  'oklch(0.44 0.11 75)',
  jung:        'oklch(0.42 0.12 135)',
  metzinger:   'oklch(0.40 0.10 240)',
  // verwandlung
  augustinus:  'oklch(0.41 0.11 145)',
  stoa:        'oklch(0.44 0.11 168)',
  rilke:       'oklch(0.45 0.12 150)',
  eckhart:     'oklch(0.45 0.10 156)',
  james:       'oklch(0.40 0.10 162)',
}

// Ordinalzahlen für das Stimmen-Label und den Synthese-Eyebrow
const ORDINAL = ['Erste', 'Zweite', 'Dritte', 'Vierte', 'Fünfte', 'Sechste', 'Siebte', 'Achte']
const ORDINAL_GEN = ['einer', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht']

const storageKey = (id: string) => `sanctum-lectio-${id}-station`

interface Props {
  lectio: Lectio
  topicData?: TopicData
}

/** Hebt den kernel-Teilstring im Absatz-HTML hervor. */
function renderWithKernel(text: string, kernel: string): React.ReactNode {
  if (!kernel || !text.includes(kernel)) return text
  const parts = text.split(kernel)
  return (
    <>
      {parts[0]}
      <em className="kernel">{kernel}</em>
      {parts.slice(1).join(kernel)}
    </>
  )
}

interface StoryParagraphProps {
  p: string
  narrative: LectioNarrative
  isHook: boolean
  isBridge: boolean
}

function StoryParagraph({ p, narrative, isHook, isBridge }: StoryParagraphProps) {
  const className = isHook ? 'hook' : isBridge ? 'bridge' : ''
  const content = (!isHook && !isBridge)
    ? renderWithKernel(p, narrative.kernel)
    : p
  return <p className={className || undefined}>{content}</p>
}

export default function LectioNarrativeViewer({ lectio, topicData }: Props) {
  // Verlassen führt dorthin zurück, wo der Leser herkam:
  // von der Lectio-Übersicht (?von=lectios) → /lectios, sonst → Tableau
  const vonLectios = useSearchParams().get('von') === 'lectios'
  const exitHref = vonLectios ? '/lectios' : `/thema/${lectio.tableauId}`

  // Stationen: 0 = Schwelle, 1…N = Stimmen, N+1 = Synthese
  const voiceSteps = lectio.path.filter(s => s.narrative)
  const totalStations = 1 + voiceSteps.length + 1

  const [idx, setIdx] = useState(0)
  const [active, setActive] = useState(0)
  const [revealKey, setRevealKey] = useState(0) // bump → CSS re-trigger
  const stationRefs = useRef<(HTMLElement | null)[]>([])
  const touchYRef = useRef<number | null>(null)
  const reducedMotion = useRef(false)

  // localStorage initialisieren
  useEffect(() => {
    reducedMotion.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raw: string | null = null
    try { raw = localStorage.getItem(storageKey(lectio.id)) } catch { /* Storage gesperrt */ }
    const saved = parseInt(raw ?? '', 10)
    if (!isNaN(saved) && saved >= 0 && saved < totalStations) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIdx(saved)    // Client-only init from localStorage – runs once on mount
      setActive(saved)
    }
  }, [totalStations, lectio.id])

  const show = useCallback((i: number) => {
    const clamped = Math.max(0, Math.min(totalStations - 1, i))
    setIdx(clamped)
    setActive(clamped)
    setRevealKey(k => k + 1)
    try { localStorage.setItem(storageKey(lectio.id), String(clamped)) } catch { /* Storage gesperrt */ }
    // scroll to top for active station
    const el = stationRefs.current[clamped]
    if (el) el.scrollTop = 0
  }, [totalStations, lectio.id])

  const next = useCallback(() => { if (idx < totalStations - 1) show(idx + 1) }, [idx, totalStations, show])
  const prev = useCallback(() => { if (idx > 0) show(idx - 1) }, [idx, show])

  // Tastatur
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Buttons/Links nicht kapern – sonst sind Dots, weiter/zurück und
      // der Verlassen-Link per Enter/Space unbedienbar.
      if (e.target instanceof HTMLElement && e.target.closest('a, button, input, [role="button"]')) return
      // Scrollbare Station: Space/Pfeil-runter/-hoch scrollen zuerst den
      // Inhalt zu Ende, bevor sie die Station wechseln (wie der Touch-Swipe).
      // Die Station hat keinen Fokus, darum scrollen wir sie selbst.
      const el = stationRefs.current[idx]
      const scrollable = el ? el.scrollHeight > el.clientHeight + 6 : false
      const atBottom = el ? el.scrollTop + el.clientHeight >= el.scrollHeight - 6 : true
      const atTop = el ? el.scrollTop <= 0 : true
      const scrollStation = (dy: number) =>
        el?.scrollBy({ top: dy, behavior: reducedMotion.current ? 'auto' : 'smooth' })
      if (e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault()
        if (scrollable && !atBottom && el) scrollStation(e.key === ' ' ? el.clientHeight * 0.85 : 64)
        else next()
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault(); next()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (scrollable && !atTop && el) scrollStation(-64)
        else prev()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault(); prev()
      } else if (e.key === 'Home') {
        show(0)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [idx, next, prev, show])

  // Touch-Swipe
  useEffect(() => {
    const onStart = (e: TouchEvent) => { touchYRef.current = e.touches[0].clientY }
    const onEnd = (e: TouchEvent) => {
      if (touchYRef.current === null) return
      const el = stationRefs.current[idx]
      const scrollable = el ? el.scrollHeight > el.clientHeight + 6 : false
      const dy = touchYRef.current - e.changedTouches[0].clientY
      if (!scrollable && Math.abs(dy) > 48) { if (dy > 0) next(); else prev() }
      touchYRef.current = null
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchend', onEnd)
    }
  }, [idx, next, prev])

  // Knoten-Name aus topicData; Konzepte und Schulen werden ebenfalls aufgelöst.
  // Doppelstationen (Array-nodeId) zeigen beide Stimmen.
  const resolveName = (id: string): string => {
    const thinker = topicData?.thinkers.find(t => t.id === id)
    if (thinker) return thinker.name
    const concept = topicData?.concepts?.find(c => c.id === id)
    if (concept) return concept.name
    const school = topicData?.schools.find(s => s.id === id)
    if (school) return school.label
    return id.replace(/-/g, ' ')
  }
  const stationName = (nodeId: string | string[]): string =>
    (Array.isArray(nodeId) ? nodeId : [nodeId]).map(resolveName).join(' · ')

  // Counter-Text
  const voiceIdx = idx - 1 // 0-based within voices; negative for Schwelle
  const isSchwelle = idx === 0
  const isSynthese = idx === totalStations - 1
  const isVoice = !isSchwelle && !isSynthese
  const counterNum = isSchwelle ? '·' : isSynthese ? '✦' : String(idx).padStart(2, '0')
  const counterLabel = isSchwelle
    ? 'Schwelle'
    : isSynthese
    ? 'Synthese'
    : (voiceSteps[voiceIdx] ? stationName(voiceSteps[voiceIdx].nodeId) : '')

  const activeVoiceColor = isVoice && voiceIdx >= 0
    ? VOICE_COLORS[String(voiceSteps[voiceIdx].nodeId)] ?? 'var(--accent)'
    : 'var(--accent)'

  // Klick auf leere Stage-Ränder → nächste Station
  const onStageClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement
    if (target.closest('a, button, .story, .invite, .untertitel, .frage, .kicker')) return
    next()
  }

  // Synthesetext in Kernel-Absätze aufteilen
  const synthParagraphs = lectio.closing_synthesis.split('\n').filter(Boolean)

  return (
    <>
      {/* Grain overlay */}
      <div aria-hidden className="grain" />

      {/* Exit – zurück zur Herkunft (Lectio-Übersicht oder Tableau) */}
      <Link href={exitHref} className="brand" aria-label={vonLectios ? 'Zurück zur Lectio-Übersicht' : 'Zurück zum Tableau'}>
        <span className="exit-arrow" aria-hidden>←</span>
        <span className="brand-text">Verlassen</span>
      </Link>

      {/* Counter (oben rechts) */}
      <div className="lc-counter" aria-live="polite" aria-atomic>
        <span className="num" style={{ color: activeVoiceColor }}>{counterNum}</span>
        {' '}
        <span className="lbl">{counterLabel}</span>
      </div>

      {/* Stage */}
      <div
        className="stage"
        style={{ ['--voice' as string]: activeVoiceColor }}
        onClick={onStageClick}
      >

        {/* 0 · Schwelle */}
        <section
          ref={el => { stationRefs.current[0] = el }}
          className={`station threshold${active === 0 ? ' active' : ''}`}
          aria-hidden={active !== 0}
        >
          <div className="station-inner">
            <p
              className="meta reveal"
              style={{ ['--d' as string]: '.1s' }}
              key={`meta-${revealKey}`}
            >
              {topicData?.topic.title ?? lectio.title}
              {' · '}{voiceSteps.length} Stimmen{' · '}~{lectio.estimated_minutes} Min
              {lectio.ton === 'erzählend-erfahrend' && ' · Erzählend'}
            </p>
            <h1
              className="frage serif reveal"
              style={{ ['--d' as string]: '.3s' }}
              key={`frage-${revealKey}`}
            >
              {lectio.title}
            </h1>
            <p
              className="untertitel reveal"
              style={{ ['--d' as string]: '.6s' }}
              key={`ut-${revealKey}`}
            >
              Eine Lectio durch {voiceSteps.length} Stimmen – langsam zu lesen.
            </p>
            <div
              className="invite reveal"
              style={{ ['--d' as string]: '.9s' }}
              key={`inv-${revealKey}`}
            >
              {lectio.intro.split('\n').filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}
            </div>
            <button
              className="enter reveal"
              style={{ ['--d' as string]: '1.3s' }}
              key={`btn-${revealKey}`}
              onClick={e => { e.stopPropagation(); next() }}
            >
              <span className="label">Eintreten</span>
              <span className="dot breath" aria-hidden />
            </button>
          </div>
        </section>

        {/* 1…N · Stimmen */}
        {voiceSteps.map((step, vi) => {
          const stationIdx = vi + 1
          const nodeId = Array.isArray(step.nodeId) ? step.nodeId[0] : step.nodeId
          const voiceColor = VOICE_COLORS[nodeId] ?? 'var(--accent)'
          const narrative = step.narrative!
          const isActive = active === stationIdx
          const ordinal = ORDINAL[vi] ?? `${vi + 1}.`

          const displayName = stationName(step.nodeId)

          // nüchtern-klar darf ein Bild haben (muss nicht) – die Nische zeigt sich
          // allein danach, ob step.image gesetzt ist, nicht mehr nach Ton.
          const showNiche = !!step.image

          return (
            <section
              key={`station-${stationIdx}`}
              id={`station-${stationIdx}`}
              role="tabpanel"
              ref={el => { stationRefs.current[stationIdx] = el }}
              className={`station voice${isActive ? ' active' : ''}${showNiche ? '' : ' nuchtern'}`}
              style={{ ['--voice' as string]: voiceColor }}
              aria-hidden={!isActive}
            >
              <div className="station-inner">
                <p
                  className="v-eyebrow reveal"
                  style={{ ['--d' as string]: '.1s' }}
                  key={`vey-${stationIdx}-${revealKey}`}
                >
                  {ordinal} Stimme · {displayName}
                </p>
                {showNiche && (
                  <div
                    className="niche-wrap reveal"
                    style={{ ['--d' as string]: '.3s' }}
                    key={`nw-${stationIdx}-${revealKey}`}
                  >
                    <div className="halo" aria-hidden />
                    <div className="niche">
                      {/* eager wie das frühere <img>: die Crossfade-Stage hält
                          Stationen gestapelt/geclippt – lazy würde nie triggern */}
                      <Image
                        src={step.image!}
                        alt=""
                        fill
                        sizes="300px"
                        loading="eager"
                        className="niche-img"
                      />
                    </div>
                  </div>
                )}
                <h2
                  className="v-name serif reveal"
                  style={{ ['--d' as string]: showNiche ? '.5s' : '.3s' }}
                  key={`vn-${stationIdx}-${revealKey}`}
                >
                  {displayName}
                </h2>
                <div
                  className="story reveal"
                  style={{ ['--d' as string]: showNiche ? '.75s' : '.5s' }}
                  key={`vs-${stationIdx}-${revealKey}`}
                >
                  <p className={showNiche ? 'hook' : 'hook-plain'}>{narrative.hook}</p>
                  {narrative.body.map((p, i) => (
                    <StoryParagraph
                      key={i}
                      p={p}
                      narrative={narrative}
                      isHook={false}
                      isBridge={false}
                    />
                  ))}
                  <p className="bridge">{narrative.bridge}</p>
                </div>
              </div>
            </section>
          )
        })}

        {/* Synthese */}
        <section
          ref={el => { stationRefs.current[totalStations - 1] = el }}
          className={`station synth${active === totalStations - 1 ? ' active' : ''}`}
          aria-hidden={active !== totalStations - 1}
        >
          <div className="station-inner">
            <p
              className="eyebrow reveal"
              style={{ ['--d' as string]: '.1s' }}
              key={`sey-${revealKey}`}
            >
              {`Nach den ${ORDINAL_GEN[voiceSteps.length - 1] ?? voiceSteps.length} Stimmen`}
            </p>
            <div
              className="story reveal"
              style={{ ['--d' as string]: '.4s' }}
              key={`ss-${revealKey}`}
            >
              {synthParagraphs.map((p, i) => {
                const isLastPara = i === synthParagraphs.length - 1
                const content = (isLastPara && lectio.closing_kernel)
                  ? renderWithKernel(p, lectio.closing_kernel)
                  : p
                return (
                  <p key={i} className={i === 0 ? 'hook' : undefined}>{content}</p>
                )
              })}
            </div>
            <p
              className="kicker serif reveal"
              style={{ ['--d' as string]: '.9s' }}
              key={`sk-${revealKey}`}
            >
              {/* closing_question mit <em> um den letzten Teil */}
              {lectio.closing_question.includes('Oder ')
                ? <>
                    {lectio.closing_question.split('Oder ')[0]}Oder{' '}
                    <em>{lectio.closing_question.split('Oder ')[1]}</em>
                  </>
                : lectio.closing_question
              }
            </p>
            <div
              className="synth-actions reveal"
              style={{ ['--d' as string]: '1.4s' }}
              key={`sa-${revealKey}`}
            >
              <button
                className="btn"
                onClick={e => { e.stopPropagation(); show(0) }}
              >
                ◦ Von vorn
              </button>
              <Link
                href={`/thema/${lectio.tableauId}`}
                className="btn solid"
                onClick={e => e.stopPropagation()}
              >
                Zur Landkarte →
              </Link>
            </div>
          </div>
        </section>

      </div>{/* /stage */}

      {/* Fuss: zurück · Dots · weiter – liegt ausserhalb der Stage und braucht
          --voice darum selbst, sonst sind aktiver Punkt und Fokusring unsichtbar */}
      <div className="lc-foot" style={{ ['--voice' as string]: activeVoiceColor }}>
        <div className="foot-row">
          <button
            className={`zurueck${idx === 0 ? ' hide' : ''}`}
            onClick={e => { e.stopPropagation(); prev() }}
            aria-label="Vorherige Station"
          >
            <span className="arr-l" aria-hidden>↑</span>
            <span>zurück</span>
          </button>
          <div
            className="dots"
            role="tablist"
            aria-label="Stationen"
            onKeyDown={e => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
              e.preventDefault(); e.stopPropagation()
              const target = e.key === 'Home' ? 0 : e.key === 'End' ? totalStations - 1
                : Math.max(0, Math.min(totalStations - 1, idx + (e.key === 'ArrowRight' ? 1 : -1)))
              show(target)
              e.currentTarget.querySelectorAll<HTMLButtonElement>('button')[target]?.focus()
            }}
          >
            {Array.from({ length: totalStations }).map((_, i) => (
              <button
                key={i}
                role="tab"
                aria-selected={i === idx}
                aria-controls={`station-${i}`}
                tabIndex={i === idx ? 0 : -1}
                aria-label={i === 0 ? 'Schwelle' : i === totalStations - 1 ? 'Synthese' : `Station ${i}: ${stationName(voiceSteps[i - 1].nodeId)}`}
                onClick={e => { e.stopPropagation(); show(i) }}
              >
                <span className="mark" />
              </button>
            ))}
          </div>
          <button
            className={`weiter${idx === totalStations - 1 ? ' hide' : ''}`}
            onClick={e => { e.stopPropagation(); next() }}
            aria-label="Nächste Station"
          >
            <span>weiter</span>
            <span className="arr" aria-hidden>↓</span>
          </button>
        </div>
      </div>

      <style jsx>{`
        /* Stage ist position:fixed – body braucht kein overflow:hidden */

        .grain {
          position: fixed; inset: 0; z-index: 0; pointer-events: none;
          opacity: 0.05; mix-blend-mode: multiply;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
        }

        /* :global – styled-jsx scoped keine Komponenten (next/link),
           nur native Elemente. Ohne :global bleibt der Link ungestylt
           und liegt unsichtbar hinter der Stage. */
        :global(.brand) {
          position: fixed; top: 22px; left: 26px; z-index: 6;
 font-size: 10px; letter-spacing: 0.14em; 
          color: oklch(0.44 0.03 65);
          display: flex; align-items: center; gap: 6px;
          text-decoration: none; cursor: pointer;
          padding: 5px 11px;
          border: 1px solid oklch(0.44 0.03 65 / 0.35);
          border-radius: 3px;
          background: oklch(0.44 0.03 65 / 0.05);
          transition: color .25s, border-color .25s, background .25s;
        }
        @media (hover: hover) {
          :global(.brand:hover) {
            color: oklch(0.30 0.04 65);
            border-color: oklch(0.44 0.03 65 / 0.65);
            background: oklch(0.44 0.03 65 / 0.10);
          }
          :global(.brand:hover .exit-arrow) { transform: translateX(-2px); }
        }
        :global(.brand:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
        :global(.exit-arrow) { font-size: 11px; line-height: 1; transition: transform .25s; }
        .lc-counter {
          position: fixed; top: 26px; right: 30px; z-index: 6;
 font-size: 10px; letter-spacing: 0.15em; 
          color: var(--fg-faint); display: flex; align-items: baseline; gap: 10px;
        }
        .lc-counter .num { font-weight: 600; transition: color .6s; }

        .stage {
          position: fixed; inset: 0; z-index: 1;
          background: radial-gradient(120% 100% at 50% 34%, var(--bg) 0%, var(--bg) 44%, var(--bg-deep) 100%);
        }
        .station {
          position: absolute; left: 0; right: 0; bottom: 0;
          top: 60px; /* unterhalb Header – Content scrollt nie in die Chrome-Zone */
          display: block; overflow-y: scroll; overflow-x: hidden;
          -webkit-overflow-scrolling: touch; touch-action: pan-y;
          opacity: 0; visibility: hidden;
          transition: opacity .7s ease; scrollbar-width: none;
        }
        .station::-webkit-scrollbar { width: 0; height: 0; }
        .station.active { opacity: 1; visibility: visible; }
        .station-inner {
          margin: 0 auto; width: 100%;
          padding: 40px 32px 150px; text-align: center;
          display: flex; flex-direction: column; align-items: center;
        }

        /* staggered reveal */
        .reveal { opacity: 0; transform: translateY(16px); }
        .station.active .reveal {
          opacity: 1; transform: none;
          transition: opacity 1.15s cubic-bezier(0.2,0.7,0.2,1),
                      transform 1.15s cubic-bezier(0.2,0.7,0.2,1);
          transition-delay: var(--d, 0s);
        }

        .eyebrow, .meta {
 font-size: 10.5px; letter-spacing: 0.16em; 
          color: var(--voice); margin: 0 0 26px; transition: color .6s;
        }
        .meta { color: var(--fg-faint); letter-spacing: 0.15em; }

        /* Schwelle */
        .frage {
          font-family: var(--font-display), 'Marcellus', serif;
          font-size: clamp(30px, 4.4vw, 56px); line-height: 1.16;
          color: var(--fg); margin: 0; max-width: 18ch;
        }
        .untertitel {
          font-style: italic; font-size: clamp(14px, 1.45vw, 17px);
          color: var(--fg-faint); margin: 24px 0 0; max-width: 48ch; line-height: 1.55;
        }
        .invite { max-width: 50ch; margin: 34px auto 0; }
        .invite p {
          font-size: clamp(15px, 1.55vw, 17.5px); line-height: 1.74;
          color: var(--fg-muted); margin: 0 0 1em;
        }
        .enter {
          margin-top: 40px; display: inline-flex; flex-direction: column;
          align-items: center; gap: 12px;
          background: none; border: none; cursor: pointer;
          color: var(--fg-muted); font-family: inherit; padding: 8px 14px;
        }
        .enter .label {
 font-size: 11px; letter-spacing: 0.16em; 
          transition: color .3s;
        }
        @media (hover: hover) { .enter:hover .label { color: var(--voice); } }
        .enter:focus-visible { outline: 2px solid var(--voice); outline-offset: 4px; border-radius: 3px; }
        .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--voice); }
        .breath { animation: breathe 4.6s ease-in-out infinite; }

        /* Stimme */
        .v-eyebrow {
 font-size: 10px; letter-spacing: 0.15em; 
          color: var(--voice); margin: 0 0 22px; transition: color .6s;
        }
        .niche-wrap { position: relative; margin: 0 0 26px; }
        .niche {
          position: relative; z-index: 2;
          width: clamp(230px, 30vw, 300px); aspect-ratio: 4 / 5;
          border-radius: 50% 50% 7% 7%; overflow: hidden;
          box-shadow: 0 1px 0 oklch(1 0 0 / 0.5) inset, 0 14px 30px -18px oklch(0.24 0.02 65 / 0.5);
        }
        .niche::after {
          content: ''; position: absolute; inset: 0; z-index: 3; pointer-events: none;
          border-radius: inherit; box-shadow: 0 0 0 1px var(--voice) inset; opacity: 0.3;
        }
        .niche-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .halo {
          position: absolute; z-index: 1; left: 50%; top: 50%;
          width: clamp(440px, 45vw, 560px); height: clamp(440px, 45vw, 560px); transform: translate(-50%,-50%);
          border-radius: 50%; pointer-events: none;
          background: radial-gradient(circle, color-mix(in oklch, var(--voice) 16%, transparent) 0%, transparent 64%);
          animation: halo 6.5s ease-in-out infinite;
        }
        .v-name {
          font-family: var(--font-display), 'Marcellus', serif;
          font-size: clamp(24px, 2.8vw, 34px); letter-spacing: 0.02em;
          color: var(--fg); margin: 0 0 30px; font-weight: 400;
        }

        /* Story */
        .story { max-width: 42ch; margin: 0 auto; text-align: left; }
        .story p {
          font-size: clamp(16px, 1.65vw, 18px); line-height: 1.78;
          color: var(--fg-muted); margin: 0 0 1.05em;
        }
        .story p.hook { color: var(--fg); }
        .story p.hook-plain {
          font-style: italic; color: var(--fg-faint);
          font-size: clamp(14px, 1.45vw, 16px); margin-bottom: 1.4em;
        }
        .story p.bridge {
          font-style: italic; color: var(--fg-faint);
          font-size: clamp(15px, 1.5vw, 16.5px); margin-top: 1.3em;
        }
        .story :global(em.kernel) {
          font-style: normal; font-weight: 500; color: var(--voice); transition: color .6s;
        }

        /* Synthese */
        .kicker {
          font-family: var(--font-display), 'Marcellus', serif;
          font-size: clamp(22px, 2.7vw, 33px); line-height: 1.4; color: var(--fg);
          margin: 36px auto 0; max-width: 22ch; letter-spacing: 0.008em; text-align: center;
        }
        .kicker em { font-style: normal; color: var(--accent); }
        .synth-actions {
          display: flex; gap: 14px; margin-top: 48px;
          flex-wrap: wrap; justify-content: center;
        }
        /* :global – der "Zur Landkarte"-CTA ist ein next/link (s.o. bei .brand) */
        :global(.btn) {
          display: inline-flex; align-items: center; gap: 9px;
          padding: 13px 22px; font-size: 11px;
 letter-spacing: 0.14em; text-decoration: none; cursor: pointer;
          border: 1px solid var(--hairline-strong); color: var(--fg-muted); background: none;
          transition: border-color .25s, color .25s, background .25s;
        }
        :global(.btn.solid) { border-color: var(--accent); color: var(--paper); background: var(--accent); }
        @media (hover: hover) {
          :global(.btn:hover) { border-color: var(--accent); color: var(--accent); }
          :global(.btn.solid:hover) {
            background: color-mix(in oklch, var(--accent) 82%, black);
            border-color: color-mix(in oklch, var(--accent) 82%, black);
            color: var(--paper);
          }
        }
        :global(.btn:focus-visible) { outline: 2px solid var(--accent); outline-offset: 3px; }

        /* Fuss */
        .lc-foot {
          position: fixed; left: 0; right: 0; bottom: 0; z-index: 6;
          padding: 52px 0 26px;
          display: flex; flex-direction: column; align-items: center;
          pointer-events: none;
          /* Deckend bis über die Beschriftung, erst darüber ausblenden –
             sonst scheint der Lesetext durch «weiter»/«zurück» */
          background: linear-gradient(to top,
            var(--bg-deep) 62%,
            color-mix(in oklch, var(--bg-deep) 55%, transparent) 82%,
            transparent);
        }
        .foot-row {
          pointer-events: auto;
          display: flex; align-items: center;
          width: 100%; max-width: 380px; padding: 0 28px;
        }
        .weiter, .zurueck {
          background: none; border: none; cursor: pointer;
          display: inline-flex; flex-direction: column; align-items: center; gap: 7px;
          color: var(--fg-muted); font-family: inherit;
          font-size: 12px; letter-spacing: 0.12em;
          transition: color .3s, opacity .4s, visibility .4s;
          min-width: 56px;
        }
        @media (hover: hover) { .weiter:hover, .zurueck:hover { color: var(--voice); } }
        .weiter:focus-visible, .zurueck:focus-visible { outline: 2px solid var(--voice); outline-offset: 4px; border-radius: 3px; }
        .arr { animation: nudge 3.6s ease-in-out infinite; }
        .arr-l { animation: nudge-up 3.6s ease-in-out infinite; }
        /* visibility: sonst nimmt der unsichtbare Knopf weiter den Tab-Fokus an */
        .weiter.hide, .zurueck.hide { opacity: 0; visibility: hidden; pointer-events: none; }

        .dots { flex: 1; min-width: 0; display: flex; justify-content: center; align-items: center; gap: 4px; }
        .dots button {
          /* 8px-Punkt in einer 24px-Trefffläche – Touch und Fokusring brauchen Raum */
          width: 24px; height: 24px; padding: 0; border: none; background: none;
          cursor: pointer; display: grid; place-items: center; border-radius: 50%;
        }
        .dots button:focus-visible { outline: 2px solid var(--voice); outline-offset: 1px; }
        .mark {
          width: 6px; height: 6px; border-radius: 50%;
          background: var(--hairline-strong);
          transition: background .35s, width .35s, border-radius .35s;
          display: block;
        }
        .dots button[aria-selected="true"] .mark {
          background: var(--voice); width: 18px; border-radius: 3px;
        }
        @media (hover: hover) { .dots button:hover .mark { background: var(--fg-faint); } }

        @keyframes breathe { 0%,100% { opacity: 0.55; } 50% { opacity: 1; } }
        @keyframes halo {
          0%,100% { opacity: 0.5; transform: translate(-50%,-50%) scale(0.92); }
          50%      { opacity: 0.9; transform: translate(-50%,-50%) scale(1.06); }
        }
        @keyframes nudge {
          0%,100% { transform: translateY(0); opacity: .65; }
          50%      { transform: translateY(4px); opacity: 1; }
        }
        @keyframes nudge-up {
          0%,100% { transform: translateY(0); opacity: .65; }
          50%      { transform: translateY(-4px); opacity: 1; }
        }

        @media (prefers-reduced-motion: reduce) {
          .station.active .reveal { transition: none; opacity: 1; transform: none; }
          .halo, .breath, .arr, .arr-l { animation: none; }
          .station { transition: none; }
        }
        @media (max-width: 640px) {
          /* .niche skaliert bereits über clamp() im Basis-Rule mit – kein
             fixer Mobile-Override mehr nötig (Zwischengrösse-Variante) */
          .station { top: 52px; }
          .station-inner { padding: 28px 22px 200px; }
          :global(.brand) { top: 14px; left: 14px; padding: 4px 9px; font-size: 9px; }
          .lc-counter { top: 16px; right: 16px; }
          /* Acht Punkte plus Beschriftung müssen auch auf 320px passen */
          .foot-row { padding: 0 14px; }
          .dots { gap: 0; }
        }
      `}</style>
    </>
  )
}
