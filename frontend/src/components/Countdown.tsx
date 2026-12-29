import { Link } from "react-router-dom";
import type { Doc, Vehicle } from "../api/types";
import { formatDate } from "../lib/dates";
import { typeLabel } from "../lib/status";
import { StatusBadge } from "./StatusBadge";

// The number shown large in a countdown, with the words that go under it.
export function countdown(daysLeft: number): { number: string; label: string } {
  if (daysLeft === 0) return { number: "0", label: "expires today" };
  const days = Math.abs(daysLeft);
  const unit = days === 1 ? "day" : "days";
  return { number: String(days), label: daysLeft > 0 ? `${unit} left` : `${unit} overdue` };
}

// Documents in order of expiry, each with a large count of the days left.
export function CountdownList({ documents, vehicles }: { documents: Doc[]; vehicles?: Vehicle[] }) {
  return (
    <ol className="countdown-list">
      {documents.map((doc) => {
        const { number, label } = countdown(doc.days_left);
        const vehicle = vehicles?.find((v) => v.id === doc.vehicle_id);
        return (
          <li key={doc.id}>
            <Link to={`/documents/${doc.id}`} className={`countdown countdown-${doc.status}`}>
              <span className="countdown-days">
                <strong>{number}</strong>
                <span>{label}</span>
              </span>
              <span className="doc-main">
                <span className="doc-title">{doc.title}</span>
                <span className="muted small">
                  {typeLabel(doc.type, doc.custom_type_label)}
                  {vehicle ? ` · ${vehicle.nickname} (${vehicle.plate_number})` : ""}
                </span>
                <span className="muted small">{formatDate(doc.expiry_date)}</span>
              </span>
              <StatusBadge status={doc.status} />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
