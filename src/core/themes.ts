import type { Theme } from './types'

const SUN = ['#FDB833', '#F7882F', '#EE5522', '#D62F1F', '#A81F16']

export const themes: Record<string, Theme> = {
  midnight: {
    id: 'midnight', name: 'Midnight', dark: true,
    bg: '#0A0A0A', text: '#F2F2EF', muted: '#8E8E8A', grid: '#1E1F1E', axis: '#8E8E8A', accent: '#5FD38D',
    labelBg: '#F2F2EF', labelText: '#0A0A0A', ring: '#2A2B2A',
    tints: ['#0F1110', '#0F1110', '#0F1110', '#0F1110'], pattern: 'none',
    good: '#5FD38D', bad: '#F07B6E', plotGradient: ['#0E1311', '#17110F'],
  },
  paper: {
    id: 'paper', name: 'Paper', dark: false,
    bg: '#FFFFFF', text: '#0B0B0B', muted: '#6B6B6B', grid: '#E8E8E8', axis: '#0B0B0B', accent: '#EE5522',
    labelBg: '#0B0B0B', labelText: '#FFFFFF', ring: '#0B0B0B',
    tints: ['#FFFFFF', '#FFFFFF', '#FFFFFF', '#FFFFFF'], pattern: 'none',
  },
  sunset: {
    id: 'sunset', name: 'Sunset', dark: false,
    bg: '#FAF8F5', text: '#141110', muted: '#6E655F', grid: '#E9E2DA', axis: '#141110', accent: '#EE5522',
    labelBg: '#141110', labelText: '#FFFFFF', ring: '#141110',
    tints: ['#FFF3E3', '#FFE9DC', '#FFF7EC', '#FDEEE6'], stripes: SUN, pattern: 'dots',
  },
  ink: {
    id: 'ink', name: 'Ink', dark: true,
    bg: '#0A0A0A', text: '#F5F5F2', muted: '#9A9A96', grid: '#232323', axis: '#F5F5F2', accent: '#F7882F',
    labelBg: '#F5F5F2', labelText: '#0A0A0A', ring: '#F5F5F2',
    tints: ['#111111', '#141414', '#141414', '#111111'], stripes: SUN, pattern: 'dots',
  },
  notebook: {
    id: 'notebook', name: 'Notebook', dark: false,
    bg: '#FBFAF4', text: '#1D2B53', muted: '#5A6687', grid: '#D7E1F2', axis: '#1D2B53', accent: '#E0457B',
    labelBg: '#1D2B53', labelText: '#FBFAF4', ring: '#1D2B53',
    tints: ['#FBFAF4', '#FBFAF4', '#FBFAF4', '#FBFAF4'], pattern: 'lines',
  },
  blueprint: {
    id: 'blueprint', name: 'Blueprint', dark: true,
    bg: '#0F2A5F', text: '#F2F6FF', muted: '#A9BCE6', grid: '#244383', axis: '#F2F6FF', accent: '#7FD1FF',
    labelBg: '#F2F6FF', labelText: '#0F2A5F', ring: '#F2F6FF',
    tints: ['#12306B', '#0F2A5F', '#0F2A5F', '#12306B'], pattern: 'grid',
  },
  terminal: {
    id: 'terminal', name: 'Terminal', dark: true,
    bg: '#07110A', text: '#B6FFC8', muted: '#6FBF84', grid: '#123220', axis: '#B6FFC8', accent: '#39FF88',
    labelBg: '#39FF88', labelText: '#07110A', ring: '#39FF88',
    tints: ['#08160D', '#0A1A10', '#0A1A10', '#08160D'], pattern: 'grid',
  },
  bubblegum: {
    id: 'bubblegum', name: 'Bubblegum', dark: false,
    bg: '#FFF0F6', text: '#3A0D2B', muted: '#8A4A73', grid: '#FAD1E4', axis: '#3A0D2B', accent: '#FF4FA3',
    labelBg: '#3A0D2B', labelText: '#FFF0F6', ring: '#3A0D2B',
    tints: ['#FFE3F0', '#E9E6FF', '#E3F7FF', '#FFF6D9'], pattern: 'dots',
  },
  quadrant: {
    id: 'quadrant', name: 'Quadrant', dark: false,
    bg: '#FFFFFF', text: '#111111', muted: '#5F5F5F', grid: '#EFEFEF', axis: '#111111', accent: '#2F6BFF',
    labelBg: '#111111', labelText: '#FFFFFF', ring: '#111111',
    tints: ['#E4F0FF', '#E5F8EA', '#FFE9E5', '#FFF6DA'], pattern: 'none',
  },
  newsprint: {
    id: 'newsprint', name: 'Newsprint', dark: false,
    bg: '#F2EEE3', text: '#161411', muted: '#5E584C', grid: '#DAD3C2', axis: '#161411', accent: '#C2261A',
    labelBg: '#161411', labelText: '#F2EEE3', ring: '#161411',
    tints: ['#F2EEE3', '#F2EEE3', '#F2EEE3', '#F2EEE3'], pattern: 'dots',
  },
}

export const themeList = Object.values(themes)
export const defaultTheme = 'paper'
