import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import Icon from '../ui/Icon';
import travelDocumentService from '../../services/travelDocument.service';
import { DOCUMENT_TYPE_LABELS, type DocumentAlert } from '../../types/travelDocument';

/**
 * Always-present attention card for expiring or expired travel documents
 * (passports, visas, IDs). Renders nothing when all documents are in good shape.
 */
export default function DocumentAlertsCard() {
  const { data: alerts } = useQuery<DocumentAlert[]>({
    queryKey: ['travel-documents', 'alerts'],
    queryFn: () => travelDocumentService.getAlerts(),
    staleTime: 10 * 60 * 1000,
  });

  if (!alerts || alerts.length === 0) return null;

  return (
    <section
      aria-labelledby="document-alerts-heading"
      className="card border-amber-300/60 dark:border-amber-500/30"
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-2">
          <Icon name="passport" size={20} className="text-amber-600 dark:text-amber-400" />
          <h2
            id="document-alerts-heading"
            className="text-base font-display font-bold text-charcoal dark:text-white"
          >
            Travel documents
          </h2>
        </div>
        <Link
          to="/settings"
          className="flex-none text-sm font-medium text-primary-600 dark:text-gold hover:underline"
        >
          Review
        </Link>
      </div>
      <ul className="space-y-1.5">
        {alerts.slice(0, 3).map((alert) => (
          <li
            key={alert.document.id}
            className="text-sm text-slate dark:text-dusk-300 flex items-baseline justify-between gap-2"
          >
            <span className="truncate">
              <span className="font-medium text-charcoal dark:text-white">
                {alert.document.name || DOCUMENT_TYPE_LABELS[alert.document.type]}
              </span>
              {' · '}
              {alert.message}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
