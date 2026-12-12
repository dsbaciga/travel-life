import { Link } from 'react-router';
import Notice from '../ui/Notice';
import { buildStoryPrompts, type TripStoryModel } from '../../utils/tripStory';

interface StoryPromptsProps {
  model: TripStoryModel;
  dayUrl: (dayKey: string) => string;
  photosUrl: string;
  /** The photo request failed: do not claim there are no photos. */
  photosUnavailable?: boolean;
}

/** Gentle suggestions for the owner when the story is thin. Renders nothing for a full story. */
export default function StoryPrompts({ model, dayUrl, photosUrl, photosUnavailable }: StoryPromptsProps) {
  // The introduction has its own buttons right above this; no need to point at it twice.
  const prompts = buildStoryPrompts(model, { photosUnavailable });
  if (prompts.length === 0) return null;
  return (
    <Notice title="To make this story richer" className="print:hidden">
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm" data-testid="story-prompts">
        {prompts.map((prompt) => (
          <li key={prompt.kind}>
            {prompt.message}{' '}
            {prompt.kind === 'journal' && prompt.dayKey && (
              <Link to={dayUrl(prompt.dayKey)} className="font-semibold underline">
                Start with the first one
              </Link>
            )}
            {(prompt.kind === 'stars' || prompt.kind === 'photos') && (
              <Link to={photosUrl} className="font-semibold underline">
                Open photos
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Notice>
  );
}
