import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { DocumentStatus } from "../api/types";
import { useDashboard, useOnboardingProgress, useVehicles } from "../api/queries";
import { useAuth } from "../auth/AuthContext";
import { CountdownList } from "../components/Countdown";
import { ErrorNotice } from "../components/ErrorNotice";
import { GettingStarted } from "../components/GettingStarted";
import { QuickAdd } from "../components/QuickAdd";
import { APP_TOUR, Tour } from "../components/Tour";
import { WelcomeDialog } from "../components/WelcomeDialog";
import { Spinner } from "../components/Spinner";
import { buildChecklist, shouldShowChecklist, shouldShowWelcome } from "../lib/onboarding";
import { STATUS_META } from "../lib/status";

const STATUSES: DocumentStatus[] = ["expired", "expiring_soon", "valid"];
// How many documents the dashboard counts down; the rest are behind "View all documents".
const COUNTDOWN_LIMIT = 5;

// The home screen: how many documents are in each state, and a countdown to the next expiries.
export function DashboardPage() {
  const { user, updateOnboarding } = useAuth();
  const dashboard = useDashboard();
  const vehicles = useVehicles();
  const progress = useOnboardingProgress();
  const [params, setParams] = useSearchParams();
  const [tourOpen, setTourOpen] = useState(false);
  // Hide the welcome the moment it is answered, without waiting for the server to confirm.
  const [welcomeAnswered, setWelcomeAnswered] = useState(false);

  // "Take the tour again" (from Settings) arrives as /dashboard?tour=1.
  const wantsTour = params.get("tour") === "1";
  useEffect(() => {
    // Wait for the page to be fully laid out (checklist included) so the tour points at the right place.
    if (wantsTour && dashboard.data && progress.data) {
      setTourOpen(true);
      const next = new URLSearchParams(params);
      next.delete("tour");
      setParams(next, { replace: true });
    }
  }, [wantsTour, dashboard.data, progress.data]);

  if (dashboard.isPending) return <Spinner label="Loading your dashboard" />;
  if (dashboard.isError) return <ErrorNotice error={dashboard.error} onRetry={() => dashboard.refetch()} />;

  const data = dashboard.data;
  const firstName = user?.full_name.split(" ")[0];
  // Each group is already in expiry order, so joined they run from most overdue to furthest away.
  const upcoming = [...data.expired, ...data.expiring_soon, ...data.valid].slice(0, COUNTDOWN_LIMIT);
  const onboarding = user?.onboarding ?? {};
  const summary = progress.data ? buildChecklist(progress.data, onboarding) : null;

  const checklist = summary && shouldShowChecklist(summary, onboarding) && (
    <GettingStarted
      summary={summary}
      onTour={() => setTourOpen(true)}
      onDismiss={() => updateOnboarding({ checklist_dismissed: true }).catch(() => undefined)}
    />
  );

  // Remember that the welcome/tour has been dealt with so it is never shown again.
  function markTourDone() {
    if (onboarding.tour_done !== true) updateOnboarding({ tour_done: true }).catch(() => undefined);
  }

  return (
    <>
      {progress.data && !welcomeAnswered && !tourOpen && shouldShowWelcome(progress.data, onboarding) && (
        <WelcomeDialog
          firstName={firstName}
          onTour={() => {
            setWelcomeAnswered(true);
            markTourDone();
            setTourOpen(true);
          }}
          onSkip={() => {
            setWelcomeAnswered(true);
            markTourDone();
          }}
        />
      )}
      {tourOpen && (
        <Tour
          steps={APP_TOUR}
          onClose={() => {
            setTourOpen(false);
            markTourDone();
          }}
        />
      )}
      <div className="page-head">
        <div>
          <h1>Hi{firstName ? `, ${firstName}` : ""}</h1>
          <p className="muted">
            {data.counts.total === 0
              ? "Add your first document and we'll remind you before it expires."
              : needsAttention(data.counts)}
          </p>
        </div>
        <Link className="btn btn-primary" to="/documents?new=1" data-tour="add-document">
          + Add document
        </Link>
      </div>

      {data.counts.total === 0 && checklist}

      <section aria-label="Summary" className="stat-grid" data-tour="summary">
        {STATUSES.map((key) => (
          <Link key={key} to={`/documents?status=${key}`} className={`stat stat-${key}`}>
            <span className="stat-number">{data.counts[key]}</span>
            <span className="stat-label">
              <span aria-hidden="true">{STATUS_META[key].icon}</span> {STATUS_META[key].label}
            </span>
          </Link>
        ))}
      </section>

      {data.counts.total === 0 ? (
        <div className="empty">
          <h2>No documents yet</h2>
          <p className="muted">Driver's licence, insurance, registration, permits: add anything that expires.</p>
          <QuickAdd />
          <p className="muted small">Or <Link to="/documents?new=1">start with a blank form</Link>.</p>
        </div>
      ) : (
        <section className="group" aria-labelledby="countdown-title">
          <h2 id="countdown-title">Expiry countdown</h2>
          <CountdownList documents={upcoming} vehicles={vehicles.data} />
          <Link className="btn btn-ghost btn-block" to="/documents">
            View all documents ({data.counts.total})
          </Link>
        </section>
      )}
      {/* Once there are documents, the countdown matters more than the checklist. */}
      {data.counts.total > 0 && checklist}
    </>
  );
}

// One sentence summarising what needs the user's attention.
function needsAttention(counts: { expired: number; expiring_soon: number }): string {
  if (counts.expired > 0) {
    return `${counts.expired} ${counts.expired === 1 ? "document has" : "documents have"} expired. Renew ${counts.expired === 1 ? "it" : "them"} soon.`;
  }
  if (counts.expiring_soon > 0) {
    return `${counts.expiring_soon} ${counts.expiring_soon === 1 ? "document is" : "documents are"} expiring within 30 days.`;
  }
  return "Everything is up to date.";
}
