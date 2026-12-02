import type { Chart, ChartInput } from './types'
import { normalizeChart, registerTemplates } from './model'

export type TemplateCategory = 'x' | 'ai' | 'tech' | 'career' | 'culture' | 'fun' | 'basic'

export interface Template {
  id: string
  name: string
  category: TemplateCategory
  blurb: string
  chart: Chart
}

export const categories: { id: TemplateCategory; label: string }[] = [
  { id: 'x', label: 'X / Twitter' },
  { id: 'ai', label: 'AI' },
  { id: 'tech', label: 'Tech' },
  { id: 'career', label: 'Career' },
  { id: 'culture', label: 'Culture' },
  { id: 'fun', label: 'Fun' },
  { id: 'basic', label: 'Basics' },
]

const t = (id: string, name: string, category: TemplateCategory, blurb: string, chart: ChartInput): Template =>
  ({ id, name, category, blurb, chart: normalizeChart({ title: name, ...chart }) })

const ax = (xMin: string, xMax: string, yMin: string, yMax: string) => ({ x: { min: xMin, max: xMax }, y: { min: yMin, max: yMax } })

export const templates: Template[] = [
  t('x-poster-types', 'What kind of poster are you?', 'x', 'Shitposter, shipper, teacher or idiot. The classic X sorting hat.', {
    subtitle: 'Place your timeline. Be honest.',
    axes: ax('Just yaps', 'Actually ships', 'Idiot / engagement bait', 'Teaches real stuff'),
    cells: ['Thread Professor', 'Ships & Teaches', 'Shitposter', 'Silent Shipper'],
    style: { theme: 'paper' },
  }),
  t('ai-creators', 'Which AI creator to follow on X', 'ai', 'The big one: 100 creators, who teaches and who ships. Dense layout with names beside avatars.', {
    subtitle: 'Who teaches something real, and who actually ships it.',
    axes: ax('Just talks', 'Actually ships', 'Hype and engagement bait', 'Teaches you real stuff'),
    style: { theme: 'midnight', aspect: '5:4', font: 'sans', density: 'dense', axisStyle: 'text', guides: true, arrows: false, quadrantTint: false, avatarSize: 40, watermark: true },
  }),
  t('dense-light', 'Big crowd map', 'basic', 'For 50 to 150 people: small avatars, names beside them, a key for the rest.', {
    title: 'Everyone on my timeline',
    axes: ax('Lurks', 'Posts nonstop', 'Bad takes', 'Good takes'),
    style: { theme: 'paper', aspect: '5:4', font: 'sans', density: 'dense', axisStyle: 'text', guides: true, arrows: false, quadrantTint: false, avatarSize: 40 },
  }),
  t('x-aura', 'Aura chart', 'x', 'Who has aura on the timeline, and who is in the negatives.', {
    subtitle: 'Peak aura, lowest aura and everything in between',
    axes: ax('Tries too hard', 'Effortless', 'Negative aura', 'Infinite aura'),
    cells: ['Mysterious', 'Main character', 'Cringe', 'NPC'],
    style: { theme: 'ink' },
  }),
  t('x-follow-worthy', 'Should you follow them?', 'x', 'Signal vs entertainment. Build the perfect following list.', {
    axes: ax('Low signal', 'High signal', 'Boring', 'Entertaining'),
    cells: ['Fun follow', 'Must follow', 'Mute', 'Bookmark only'],
    style: { theme: 'sunset' },
  }),
  t('x-reply-guys', 'Reply guy census', 'x', 'From lurker to in-every-thread, valuable to unhinged.', {
    axes: ax('Lurker', 'In every reply', 'Unhinged', 'Adds value'),
    style: { theme: 'quadrant' },
  }),
  t('x-founders', 'Founders on X', 'x', 'Posts about building vs actually building.', {
    axes: ax('Posts about building', 'Builds', 'Cringe', 'Based'),
    cells: ['Based poster', 'Real one', 'LinkedIn energy', 'Heads-down'],
    style: { theme: 'newsprint' },
  }),
  t('x-alignment', 'X poster alignment', 'x', 'A 3×3 alignment chart for your mutuals.', {
    grid: { cols: 3, rows: 3 },
    axes: ax('Lawful', 'Chaotic', 'Evil', 'Good'),
    cells: ['Lawful Teacher', 'Neutral Teacher', 'Chaotic Teacher', 'Lawful Shipper', 'True Neutral Lurker', 'Chaotic Shipper', 'Lawful Ratio-er', 'Neutral Reply Guy', 'Chaotic Shitposter'],
    style: { theme: 'paper', quadrantTint: false },
  }),
  t('alignment', 'Alignment chart', 'fun', 'Lawful good to chaotic evil. A timeless 3×3.', {
    grid: { cols: 3, rows: 3 },
    axes: ax('Lawful', 'Chaotic', 'Evil', 'Good'),
    cells: ['Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'True Neutral', 'Chaotic Neutral', 'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'],
    style: { theme: 'newsprint', quadrantTint: false },
  }),
  t('ai-tools', 'Every AI tool: worth it or hype?', 'ai', 'Underrated vs overhyped, fun toy vs changed how I work.', {
    axes: ax('Overhyped', 'Underrated', 'Fun to try', 'Changed how I work'),
    style: { theme: 'sunset' },
    items: [
      { kind: 'domain', domain: 'anthropic.com', name: 'Claude', x: 78, y: 86 },
      { kind: 'domain', domain: 'openai.com', name: 'ChatGPT', x: 30, y: 80 },
      { kind: 'domain', domain: 'cursor.com', name: 'Cursor', x: 62, y: 74 },
      { kind: 'domain', domain: 'midjourney.com', name: 'Midjourney', x: 40, y: 26 },
    ],
  }),
  t('local-ai-hardware', 'Local AI hardware tier', 'tech', 'Price vs how based it is for running models at home.', {
    axes: ax('Cheap', 'Expensive', 'Mid for local AI', 'Based for local AI'),
    style: { theme: 'terminal' },
    items: [
      { kind: 'text', name: 'RTX 3090', x: 30, y: 82 },
      { kind: 'text', name: 'RTX 4090', x: 62, y: 76 },
      { kind: 'text', name: 'Mac Studio', x: 80, y: 70 },
      { kind: 'text', name: 'Laptop iGPU', x: 12, y: 14 },
    ],
  }),
  t('college-degrees', 'How useless is your college degree?', 'career', 'High paying vs useful in the AI era. The one that started it all.', {
    axes: ax('Low paying', 'High paying', 'Useless', 'Useful'),
    style: { theme: 'quadrant' },
  }),
  t('how-cooked', 'How cooked is your job?', 'career', 'AI-proof or fully cooked, broke or paid.', {
    axes: ax('AI-proof', 'Fully cooked', 'Low pay', 'High pay'),
    cells: ['Safe & paid', 'Enjoy it while it lasts', 'Safe but broke', 'Cooked'],
    style: { theme: 'sunset' },
  }),
  t('frameworks', 'JS frameworks', 'tech', 'Easy to learn vs actually loved.', {
    axes: ax('Easy', 'Painful', 'Hated', 'Loved'),
    style: { theme: 'blueprint' },
    items: [
      { kind: 'domain', domain: 'react.dev', name: 'React', x: 45, y: 64 },
      { kind: 'domain', domain: 'svelte.dev', name: 'Svelte', x: 22, y: 84 },
      { kind: 'domain', domain: 'angular.dev', name: 'Angular', x: 82, y: 30 },
    ],
  }),
  t('startup-ideas', 'Startup idea matrix', 'tech', 'Hard to build vs market size. Find the gold.', {
    axes: ax('Easy to build', 'Hard to build', 'No market', 'Huge market'),
    cells: ['Do it now', 'Venture scale', 'Weekend project', 'Graveyard'],
    style: { theme: 'quadrant' },
  }),
  t('green-flags', 'Green flag / red flag', 'culture', 'Boring vs fun, red flag vs green flag.', {
    axes: ax('Boring', 'Fun', 'Red flag', 'Green flag'),
    style: { theme: 'bubblegum' },
  }),
  t('games', 'Games tier map', 'culture', 'Casual or sweaty, mid or peak.', {
    axes: ax('Casual', 'Sweaty', 'Mid', 'Peak'),
    style: { theme: 'ink' },
  }),
  t('characters-aura', 'Character aura chart', 'culture', 'Any show, game or anime. Aura vs moral compass.', {
    axes: ax('Villain', 'Hero', 'No aura', 'Max aura'),
    style: { theme: 'ink' },
  }),
  t('snacks', 'Snack chart', 'fun', 'Healthy vs delicious. Settle it.', {
    axes: ax('Unhealthy', 'Healthy', 'Gross', 'Delicious'),
    style: { theme: 'bubblegum' },
    items: [
      { kind: 'emoji', emoji: '🍕', name: 'Pizza', x: 18, y: 90 },
      { kind: 'emoji', emoji: '🥦', name: 'Broccoli', x: 92, y: 28 },
      { kind: 'emoji', emoji: '🍓', name: 'Strawberry', x: 80, y: 84 },
      { kind: 'emoji', emoji: '🌭', name: 'Hot dog', x: 10, y: 52 },
    ],
  }),
  t('coffee', 'Coffee order judgement', 'fun', 'Basic vs pretentious, gross vs elite.', {
    axes: ax('Basic', 'Pretentious', 'Gross', 'Elite'),
    style: { theme: 'newsprint' },
  }),
  t('effort-impact', 'Effort / impact', 'basic', 'The product-manager classic. Quick wins top-left.', {
    axes: ax('Low effort', 'High effort', 'Low impact', 'High impact'),
    cells: ['Quick wins', 'Big bets', 'Fill-ins', 'Money pit'],
    style: { theme: 'quadrant' },
  }),
  t('blank', 'Blank 2×2', 'basic', 'Your axes, your rules.', {
    title: 'Untitled chart',
    axes: ax('Low', 'High', 'Low', 'High'),
    style: { theme: 'paper' },
  }),
  t('blank-3x3', 'Blank 3×3', 'basic', 'Nine boxes for finer judgement.', {
    title: 'Untitled chart',
    grid: { cols: 3, rows: 3 },
    axes: ax('Low', 'High', 'Low', 'High'),
    style: { theme: 'paper', quadrantTint: false },
  }),
]

export function getTemplate(id: string): Template | undefined {
  return templates.find(t => t.id === id)
}

registerTemplates(getTemplate)
