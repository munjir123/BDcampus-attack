import '@fontsource/chakra-petch/500.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource/hind-siliguri/400.css';
import '@fontsource/hind-siliguri/500.css';
import '@fontsource/hind-siliguri/600.css';
import 'leaflet/dist/leaflet.css';
import './index.css';
import { MotionConfig } from 'framer-motion';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useGame } from './lib/store';

function Root() {
  const reduced = useGame((s) => s.settings.reducedMotion);
  return <MotionConfig reducedMotion={reduced ? 'always' : 'user'}><App /></MotionConfig>;
}
createRoot(document.getElementById('root')!).render(<Root />);
