import { BookOpen, Bot, BrainCircuit, CircleDollarSign, Cpu, FlaskConical, Landmark, Library, Lightbulb, Lock, Microscope, Radiation, Rocket, ShieldAlert, ShieldCheck, ShieldHalf, Sparkles, Star, Target, Users, Wifi, Zap, type LucideIcon } from 'lucide-react';
import { NEUTRAL_COLOR, PLAYER_COLORS, type AttackId, type DefenseId, type UniversityType, type UpgradeId } from '@campus/shared';

export const ATTACK_UI: Record<AttackId, { icon: LucideIcon; color: string }> = {
  cyber: { icon: Wifi, color: '#37d5ff' }, knowledge: { icon: BookOpen, color: '#ffb84d' }, tech: { icon: Cpu, color: '#5b8cff' }, research: { icon: Microscope, color: '#2fe38c' },
  student: { icon: Users, color: '#ffd84d' }, ai: { icon: Bot, color: '#c77dff' }, mission: { icon: Target, color: '#ff7ac8' }, mega: { icon: Radiation, color: '#ff4d6a' },
};
export const DEFENSE_UI: Record<DefenseId, { icon: LucideIcon; color: string }> = {
  shield: { icon: ShieldCheck, color: '#37d5ff' }, firewall: { icon: BrainCircuit, color: '#c77dff' }, research: { icon: FlaskConical, color: '#2fe38c' }, wall: { icon: Library, color: '#ffb84d' },
  student: { icon: Users, color: '#ffd84d' }, barrier: { icon: Zap, color: '#5b8cff' }, emergency: { icon: ShieldAlert, color: '#ff4d6a' },
};
export const UPGRADE_UI: Record<UpgradeId, LucideIcon> = { research: FlaskConical, tech: Rocket, innovation: Lightbulb, ai: BrainCircuit, library: Library, student: Users, cyber: Lock, energy: Zap };
export const RES_UI = { coins: { icon: CircleDollarSign, color: '#ffc94d', label: 'Coins' }, energy: { icon: Zap, color: '#37d5ff', label: 'Energy' }, research: { icon: FlaskConical, color: '#2fe38c', label: 'Research' }, reputation: { icon: Star, color: '#ff9ad5', label: 'Reputation' }, xp: { icon: Sparkles, color: '#c9a6ff', label: 'XP' } } as const;
export const TYPE_UI: Record<UniversityType, { label: string; icon: LucideIcon; color: string }> = { public: { color: '#45b8ff', label: 'Public', icon: Landmark }, private: { color: '#b58cff', label: 'Private', icon: ShieldHalf }, international: { color: '#ffc94d', label: 'International', icon: Star }, special: { color: '#ff7ac8', label: 'Medical college', icon: Sparkles } };
export const AVATAR: Record<string, string> = { falcon: '🦅', tiger: '🐅', dolphin: '🐬', doel: '🐦', owl: '🦉', elephant: '🐘', crocodile: '🐊', otter: '🦦' };
export const ownerColor = (o: number | null | undefined) => (o === null || o === undefined ? NEUTRAL_COLOR : PLAYER_COLORS[o]);
export const fmt = (n: number) => (n >= 100000 ? `${Math.round(n / 1000)}k` : Math.floor(n).toLocaleString('en-US'));
export const time = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
export const ago = (d: string) => { const s = (Date.now() - new Date(d).getTime()) / 1000; return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`; };
export const MODE_NAME: Record<string, string> = { campaign: 'Campaign', conquest: 'Bangladesh Conquest', division: 'Division War', multiplayer: 'Multiplayer', ai: 'AI Challenge', time: 'Time Attack' };
