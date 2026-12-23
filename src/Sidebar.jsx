import React, { useEffect, useState } from 'react';
import { loadNotes, addNote, removeNoteById, upcomingEvents, removeEventById, eventLine } from './lib/organizer.js';
import { listReminders, removeReminderById } from './lib/notify.js';
import { TOPICS, TOPIC_IDS, PROMPT_MAX } from './lib/memory.js';
import { fmtDayClock } from './lib/time.js';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const pad = (n) => String(n).padStart(2, '0');

function reminderLine(r) {
  if (r.repeat === 'weekly') return 'jeden ' + WEEKDAYS[r.weekday - 1] + ' ' + pad(r.hour) + ':' + pad(r.minute) + ' Uhr';
  if (r.repeat === 'daily') return 'täglich ' + pad(r.hour) + ':' + pad(r.minute) + ' Uhr';
  return fmtDayClock(new Date(r.at)) + ' Uhr';
}

const TABS = [
  ['termine', 'Termine'],
  ['notizen', 'Notizen'],
  ['erinnerungen', 'Erinnerungen'],
  ['gedaechtnis', 'Gedächtnis'],
];

// Versteckte Seitenleiste: öffnet sich mit einem Tipp auf "Vision" oben links.
export default function Sidebar({ open, onClose, tick, onChange, facts, onDropFact }) {
  const [tab, setTab] = useState('termine');
  const [draft, setDraft] = useState('');
  const [, force] = useState(0);

  // Beim Öffnen und bei Änderungen (auch per Sprache) neu zeichnen
  useEffect(() => {
    if (open) force((n) => n + 1);
  }, [open, tick]);

  const events = open ? upcomingEvents(60) : [];
  const notes = open ? loadNotes() : [];
  const reminders = open ? listReminders() : [];

  const submitNote = (e) => {
    e.preventDefault();
    try {
      addNote(draft);
      setDraft('');
      onChange();
    } catch {
      // leer: nichts tun
    }
  };

  const empty = (text) => <p className="empty">{text}</p>;

  return (
    <div className={'side-wrap' + (open ? ' open' : '')} aria-hidden={!open}>
      <div className="side-scrim" onClick={onClose} />
      <aside className="side">
        <div className="side-head">
          <h2>Vision</h2>
          <button className="done" onClick={onClose}>
            Schließen
          </button>
        </div>

        <div className="tabs">
          {TABS.map(([id, label]) => (
            <button key={id} className={'tab' + (tab === id ? ' sel' : '')} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="side-body">
          {tab === 'termine' && (
            <>
              {events.length === 0 && empty('Keine Termine. Sag Vision zum Beispiel: „Trag Freitag um 15 Uhr Zahnarzt ein.“')}
              {events.map((e) => (
                <div key={e.id} className="item">
                  <span>{eventLine(e)}</span>
                  <button
                    aria-label="Löschen"
                    onClick={() => {
                      removeEventById(e.id);
                      onChange();
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </>
          )}

          {tab === 'notizen' && (
            <>
              <form className="noteform" onSubmit={submitNote}>
                <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Neue Notiz …" enterKeyHint="done" />
                <button type="submit">+</button>
              </form>
              {notes.length === 0 && empty('Keine Notizen. Sag Vision: „Notier dir, dass ich Milch brauche.“')}
              {[...notes].reverse().map((n) => (
                <div key={n.id} className="item">
                  <span>{n.text}</span>
                  <button
                    aria-label="Löschen"
                    onClick={() => {
                      removeNoteById(n.id);
                      onChange();
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </>
          )}

          {tab === 'erinnerungen' && (
            <>
              {reminders.length === 0 && empty('Keine Erinnerungen. Sag: „Erinnere mich jeden Abend um 22 Uhr ans Dehnen.“')}
              {reminders.map((r) => (
                <div key={r.id} className="item">
                  <span>
                    <em>{reminderLine(r)}</em>
                    <br />
                    {r.text}
                  </span>
                  <button
                    aria-label="Löschen"
                    onClick={async () => {
                      await removeReminderById(r.id);
                      onChange();
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </>
          )}

          {tab === 'gedaechtnis' && (
            <>
              {facts.length === 0 && empty('Vision hat sich noch nichts gemerkt. Er merkt sich Dauerhaftes aus euren Gesprächen.')}
              {facts.length > PROMPT_MAX && (
                <p className="empty">Vision kennt im Gespräch die neuesten {PROMPT_MAX} von {facts.length} Einträgen. Ältere bleiben gespeichert.</p>
              )}
              {TOPIC_IDS.map((id) => {
                const items = facts.map((f, i) => ({ f, i })).filter((x) => x.f.k === id);
                if (!items.length) return null;
                return (
                  <div key={id} className="topic">
                    <h3>{TOPICS[id]}</h3>
                    {items.map(({ f, i }) => (
                      <div key={i} className="item">
                        <span>{f.t}</span>
                        <button aria-label="Vergessen" onClick={() => onDropFact(i)}>
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
