import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { openPanel, type PanelId } from '../lib/store';
import { BottomPanel } from '../components/BottomPanel';
import { HomePanel } from './Home';
import { Multiplayer } from './Multiplayer';
import { InventoryPanel, LeaderboardPanel, MissionsPanel } from './Progress';
import { ProfilePanel, SettingsPanel } from './Account';
import { AttackCenter, DefenseCenter, UpgradesPanel } from './War';

const PANELS: Record<PanelId, { title: string; C: () => React.ReactNode }> = {
  home: { title: 'Home', C: HomePanel }, attack: { title: 'Attack Center', C: AttackCenter }, defense: { title: 'Defense Center', C: DefenseCenter }, upgrades: { title: 'Campus Upgrades', C: UpgradesPanel },
  missions: { title: 'Missions and badges', C: MissionsPanel }, leaderboard: { title: 'Leaderboard', C: LeaderboardPanel }, inventory: { title: 'Inventory', C: InventoryPanel }, settings: { title: 'Settings', C: SettingsPanel },
  multiplayer: { title: 'Multiplayer', C: Multiplayer }, activity: { title: 'Activity', C: () => <BottomPanel stacked /> }, profile: { title: 'Player profile', C: ProfilePanel },
};

/** Panels slide over the map, which stays visible at the edge on wide screens. */
export function PanelHost({ id }: { id: PanelId }) {
  const { title, C } = PANELS[id];
  return (
    <motion.section aria-label={title} className="absolute inset-0 z-[560] flex flex-col border-r border-line bg-[#081029f5] backdrop-blur-md lg:right-auto lg:w-[min(100%,860px)]" initial={{ x: -50, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -50, opacity: 0 }} transition={{ type: 'tween', duration: 0.2 }}>
      <header className="flex items-center justify-between border-b border-line px-4 py-2.5 sm:px-6"><h2 className="text-2xl font-bold">{title}</h2><button className="btn ghost sm" onClick={() => openPanel(null)}><X size={16} />Show map</button></header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6" key={id}><C /></div>
    </motion.section>
  );
}
