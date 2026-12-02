import { InterviewRunView } from "./atlas/interview-run-view";
import { createClientUUID } from "./uuid";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { GitBranch } from "lucide-react";
import { api, ApiError, errorText, post, readStored, saveStored } from "./api";
import { useAuth } from "./auth";
import { useLibrary } from "./library/context";
import { rememberAnswer, type AnswerReceipt } from "./training-state";
import type { Source } from "./types";
import { MockSetup } from "./mock-setup";
import { ErrorBox, Spinner } from "./ui";
import type { InterviewSession } from "./interview-types";
import "./interview.css";

type GraphCommand = {
  folderId?: string;
  session_id: string;
  kind: "answer" | "undo";
  body: {
    command_id: string;
    presentation_id?: string;
    expected_version?: number;
    action?: string;
    event_id?: string;
  };
};

export function InterviewPage() {
  const location = useLocation();
  const [initialSources, setInitialSources] = useState<Source[] | undefined>(
    () => location.state?.mockSources,
  );
  const explicitSetup = useRef(!!initialSources?.length);
  useEffect(() => {
    if (location.state?.mockSources?.length) {
      setInitialSources(location.state.mockSources);
      explicitSetup.current = true;
      setView(null);
      setLoading(false);
    }
  }, [location.key]);
  const { user } = useAuth();
  const { data, reload } = useLibrary();
  const storageKey = `knowledge:interview:${user.id}`;
  const [sessionID, setSessionID] = useState(
    () => readStored<string>(storageKey) || "",
  );
  const [view, setView] = useState<InterviewSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function restore() {
    setLoading(true);
    setError("");
    try {
      const remembered = sessionID || readStored<string>(storageKey);
      const restored = await api<InterviewSession>(
        remembered
          ? `/training/sessions/${remembered}`
          : "/training/mock-interviews/active",
      );
      if (restored.graph?.state.practice_only) {
        // An active run may be recovered on a new browser with no local ID.
        // Keep its identity so completion + reload still allows server Undo.
        saveStored(storageKey, restored.session.id);
        setView(restored);
      } else {
        // Old plan-backed graph sessions retain their API/SRS semantics,
        // but must never be presented as practice-only Mock Interview.
        saveStored(storageKey, null);
        setSessionID("");
        setView(null);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        saveStored(storageKey, null);
        setSessionID("");
      } else setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (explicitSetup.current) {
      setLoading(false);
      return;
    }
    void restore();
  }, [sessionID]);
  function opened(next: InterviewSession) {
    explicitSetup.current = false;
    saveStored(storageKey, next.session.id);
    setSessionID(next.session.id);
    setView(next);
    void reload();
  }
  if (loading) return <Spinner label="Opening your interview…" />;
  return (
    <div className="atlas-library-fidelity atlas-focus-fidelity atlas-interview-fidelity">
      {error && <ErrorBox error={error} retry={() => void restore()} />}
      {view ? (
        <InterviewRun
          key={view.session.id}
          initial={view}
          onSetup={() => {
            explicitSetup.current = true;
            setInitialSources(undefined);
            setView(null);
            setSessionID("");
            saveStored(storageKey, null);
          }}
        />
      ) : (
        <MockSetup
          folders={(data?.folders || []).filter(
            (f) => f.template_key === "interview_questions",
          )}
          onStarted={opened}
          initialSources={initialSources}
        />
      )}
    </div>
  );
}

function InterviewRun({
  initial,
  onSetup,
}: {
  initial: InterviewSession;
  onSetup: () => void;
}) {
  const { user } = useAuth();
  const pendingKey = `knowledge:interview:pending:${user.id}`;
  const { notify } = useLibrary();
  const [view, setView] = useState(initial);
  const [revealedID, setRevealedID] = useState("");
  const [debug, setDebug] = useState(false);
  const [busy, setBusy] = useState(false);
  const [difficultyBusy, setDifficultyBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<GraphCommand | null>(
    readStored<GraphCommand>(pendingKey),
  );
  const lock = useRef(false);
  const mounted = useRef(false);
  const card = view.current;
  const undoActions = view.undo_actions || [];
  async function send(command: GraphCommand) {
    if (lock.current || difficultyBusy) return;
    lock.current = true;
    setBusy(true);
    setError("");
    pending.current = command;
    saveStored(pendingKey, command);
    try {
      const response = await post<
        InterviewSession | ({ session: InterviewSession } & AnswerReceipt)
      >(
        `/training/sessions/${command.session_id}/${command.kind === "answer" ? "actions" : "undo"}`,
        command.body,
      );
      const next = "current" in response ? response : response.session;
      if (
        command.kind === "answer" &&
        "event" in response &&
        !(await rememberAnswer(
          user.id,
          command.folderId,
          command.body,
          response,
        ))
      )
        notify(
          "Ответ сохранён. Не удалось обновить недавние папки в этом браузере.",
        );
      if (
        readStored<GraphCommand>(pendingKey)?.body?.command_id ===
        command.body.command_id
      )
        saveStored(pendingKey, null);
      if (!mounted.current) return;
      pending.current = null;
      setView(next);
      setRevealedID("");
      if (next.session.status === "active" && !next.current) {
        try {
          const current = await api<InterviewSession>(
            `/training/sessions/${next.session.id}`,
          );
          if (mounted.current) setView(current);
        } catch (refreshError) {
          if (mounted.current) setError(errorText(refreshError));
        }
      }
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        pending.current = null;
        saveStored(pendingKey, null);
        if (e.status === 409) {
          try {
            setView(
              await api<InterviewSession>(
                `/training/sessions/${view.session.id}`,
              ),
            );
            setRevealedID("");
          } catch (refreshError) {
            setError(errorText(refreshError));
            return;
          }
        }
      }
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function answer(action: string) {
    if (!card || pending.current || busy) return;
    void send({
      folderId: card.folder_id,
      session_id: view.session.id,
      kind: "answer",
      body: {
        command_id: createClientUUID(),
        presentation_id: card.id,
        expected_version: card.progress_version,
        action,
      },
    });
  }
  async function finish() {
    if (lock.current || pending.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      setView(
        await post<InterviewSession>(
          `/training/sessions/${view.session.id}/finish`,
        ),
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    if (pending.current?.session_id === view.session.id) {
      setError(
        "Your last action has not been confirmed. Retry to continue safely.",
      );
    }
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <>
      <InterviewRunView
        view={view}
        busy={busy || !!pending.current}
        difficultyBusy={difficultyBusy}
        onDifficulty={setDifficultyBusy}
        revealed={!!card && revealedID === card.id}
        onFlip={() =>
          card && setRevealedID(revealedID === card.id ? "" : card.id)
        }
        onAnswer={answer}
        onFinish={finish}
        onSetup={onSetup}
        onDebug={() => setDebug(!debug)}
        onUndo={() => {
          if (!undoActions.length) return;
          void send({
            session_id: view.session.id,
            kind: "undo",
            body: {
              command_id: createClientUUID(),
              event_id: undoActions[0],
            },
          });
        }}
      />
      {error && (
        <ErrorBox
          error={error}
          retry={
            pending.current ? () => void send(pending.current!) : undefined
          }
        />
      )}
      {debug && <GraphDebug view={view} />}
    </>
  );
}

function GraphDebug({ view }: { view: InterviewSession }) {
  const current = view.current?.interview_graph;
  const graph = view.graph?.state;
  const selection = view.graph?.selection;
  return (
    <section className="interview-debug">
      <h2>
        <GitBranch size={18} /> Graph debug
      </h2>
      <div className="interview-debug-meta">
        <span>
          Root <b>{current?.root_index ?? graph?.current_root ?? "—"}</b>
        </span>
        <span>
          Depth{" "}
          <b>
            {current?.depth ?? graph?.current_depth ?? "—"} /{" "}
            {graph?.config.max_depth_per_branch ?? "—"}
          </b>
        </span>
        <span>
          Probe <b>{current ? String(current.probe) : "—"}</b>
        </span>
        <span>
          Review credit <b>{current ? String(current.review_credit) : "—"}</b>
        </span>
      </div>
      <p>
        {selection?.selection_reason ||
          "No selection explanation is available yet."}
      </p>
      {!!selection?.detected_concepts?.length && (
        <>
          <h3>Routing concepts</h3>
          <div className="interview-concept-chips">
            {selection.detected_concepts.map((match, i) => (
              <span key={`${match.slug}-${i}`}>
                {match.slug}
                <small>{match.source}</small>
                <b>{match.strength.toFixed(2)}</b>
              </span>
            ))}
          </div>
        </>
      )}
      {!!selection?.candidates?.length && (
        <table>
          <thead>
            <tr>
              <th>Candidate</th>
              <th>Score</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {selection.candidates.map((candidate) => (
              <tr key={candidate.material_id}>
                <td>
                  {candidate.seed_key ||
                    candidate.question ||
                    candidate.material_id}
                </td>
                <td>{candidate.score.toFixed(2)}</td>
                <td>{candidate.reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
