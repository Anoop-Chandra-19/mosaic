import { AppTooltipProvider } from '@/components/ui-kit';
import { useNoSelectionBehindLayers } from '@/components/useNoSelectionBehindLayers';
import { AppShell } from '@/features/shell/AppShell';
import { useScrollbarReveal } from '@/lib/scrollbarReveal';
import { useScrollingMark } from '@/lib/scrollingMark';

function App() {
  useNoSelectionBehindLayers();
  useScrollbarReveal();
  useScrollingMark();

  return (
    <AppTooltipProvider>
      <AppShell />
    </AppTooltipProvider>
  );
}

export default App;
