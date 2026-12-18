import { FoundationPreview } from '@/components/FoundationPreview';

// Only mounted while restoring the session or showing a startup error with Retry.
export default function Entry() {
  return <FoundationPreview />;
}
