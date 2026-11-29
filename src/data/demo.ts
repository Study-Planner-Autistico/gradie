// DATI DIMOSTRATIVI — solo per mostrare i componenti. Nessun backend è stato scelto (dec. 53).
import type { TintName } from '../theme';

export const demoUser = { firstName: 'Giulia', lastName: 'Rossi', email: 'giulia.rossi@example.com' };

/** Dispositivi collegati all'account (dec. 56), solo dimostrativi. Il primo è quello in uso. */
export const demoDevices = [
  { id: 'd1', name: 'iPhone 16', kind: 'phone', place: 'Milano', lastSeen: 'now' },
  { id: 'd2', name: 'iPad Air', kind: 'tablet', place: 'Milano', lastSeen: '2026-11-21' },
  { id: 'd3', name: 'Safari su Mac', kind: 'desktop', place: 'Bergamo', lastSeen: '2026-11-15' },
] as const;
export type DemoDevice = (typeof demoDevices)[number];

/** Profilo social (dec. 33): foto, nome, bio, follower/seguiti, interessi, post, salvati. Privato di default (dec. 15). */
export const demoProfile = {
  bio: '',
  following: 29,
  followers: 12,
  posts: 8,
  saved: 5,
  interests: [
    { label: 'Matematica', icon: 'calculator', tint: 'lesson' },
    { label: 'Fotografia', icon: 'camera', tint: 'appointment' },
    { label: 'Lettura', icon: 'book', tint: 'official' },
  ] as { label: string; icon: 'calculator' | 'camera' | 'book'; tint: TintName }[],
  moreInterests: 4,
};

export type DemoEnvironment = { id: string; name: string; detail: string; kind: 'superiori' | 'universita' };

/** Ambienti = istituti (dec. 62). */
export const demoEnvironments: DemoEnvironment[] = [
  // L'università viene prima: è l'ambiente di partenza (dec. 196).
  { id: 'env-2', name: 'Università di Bologna', detail: 'Ingegneria Informatica · 1° anno', kind: 'universita' },
  { id: 'env-1', name: 'Liceo Scientifico G. Galilei', detail: '4ª B · Scientifico', kind: 'superiori' },
];

export type DemoAgendaItem = {
  id: string;
  kind: TintName;
  title: string;
  start?: string;
  end?: string;
  meta?: string;
  /** Lezione dell'orario del docente: non modificabile (dec. 102). */
  locked?: boolean;
  /** Materia a cui si riferisce: dà il colore nella striscia dei giorni e sul binario (dec. 151). */
  subject?: string;
  /** Giorni dalla data odierna (0 = oggi). */
  dayOffset: number;
};

export const demoAgenda: DemoAgendaItem[] = [
  // Università di Bologna, Ingegneria Informatica (dec. 196).
  { id: 'a1', kind: 'lesson', title: 'Analisi I', subject: 'Analisi I', start: '09:00', end: '11:00', meta: 'Aula 0.4', locked: true, dayOffset: 0 },
  { id: 'a2', kind: 'lesson', title: 'Fisica I', subject: 'Fisica I', start: '11:00', end: '13:00', meta: 'Aula Magna', dayOffset: 0 },
  { id: 'a3', kind: 'official', title: 'Ricevimento di Geometria', start: '14:30', end: '15:00', meta: 'Studio 3.12', dayOffset: 0 },
  { id: 'a9', kind: 'activity', title: 'Esercizi di Fisica I, foglio 3', subject: 'Fisica I', meta: 'Compito', dayOffset: 0 },
  { id: 'a4', kind: 'appointment', title: 'Allenamento pallavolo', start: '17:30', end: '19:00', dayOffset: 0 },
  { id: 'a5', kind: 'activity', title: 'Prova parziale di Geometria', subject: 'Geometria', meta: 'Esame', dayOffset: 1 },
  { id: 'a6', kind: 'lesson', title: 'Programmazione', subject: 'Programmazione', start: '09:00', end: '12:00', meta: 'Lab. 2', locked: true, dayOffset: 1 },
  { id: 'a7', kind: 'activity', title: 'Esercizi di Analisi I, cap. 4', subject: 'Analisi I', meta: 'Compito', dayOffset: 2 },
  { id: 'a10', kind: 'activity', title: 'Progetto di Programmazione', subject: 'Programmazione', meta: 'Consegna', dayOffset: 5 },
  { id: 'a8', kind: 'holiday', title: 'Ponte dell’Immacolata', meta: 'Chiusura ateneo', dayOffset: 4 },
];

/** Classe (superiori) o corso (università) dell'ambiente, per il riquadro in fondo alla Home (dec. 124). */
export type DemoTeacher = { id: string; name: string; initials: string; color: string };
export type DemoClass = {
  id: string;
  name: string;
  detail: string;
  students: number;
  teachers: number;
  news: number;
  members: string[];
  /** Docente della classe, mostrato nella pagina della classe con una cornice diversa (dec. 226). */
  teacher: DemoTeacher;
};

export const demoClasses: Record<string, DemoClass> = {
  'env-1': {
    id: 'c-4b', name: '4ª B', detail: 'Liceo Scientifico G. Galilei', students: 24, teachers: 9, news: 2, members: ['MR', 'LB', 'AF', 'GC', 'SP', 'EV', 'TM', 'NC'],
    teacher: { id: 't1', name: 'Prof.ssa Bianchi', initials: 'EB', color: '#5D55D7' },
  },
  'env-2': {
    id: 'c-ing1', name: 'Ingegneria Informatica', detail: 'Università di Bologna · 1° anno', students: 186, teachers: 14, news: 1, members: ['DG', 'FR', 'CL', 'MB', 'AV', 'PS', 'IR', 'GT'],
    teacher: { id: 't2', name: 'Prof. Rossi', initials: 'GR', color: '#5D55D7' },
  },
};

/** Documenti condivisi nella classe da compagni e docente (dec. 226), ognuno in una materia (dec. 227). `by` = id di un amico o del docente. */
export type DemoClassDoc = { id: string; name: string; by: string; daysAgo: number; subject: string };
export const demoClassDocs: Record<string, DemoClassDoc[]> = {
  'c-4b': [
    { id: 'd1', name: 'Programma di Fisica.pdf', by: 't1', daysAgo: 6, subject: 'Fisica' },
    { id: 'd2', name: 'Appunti Promessi Sposi cap. 8.docx', by: 'f2', daysAgo: 2, subject: 'Italiano' },
    { id: 'd3', name: 'Ricerca di Storia - gruppo 3.pptx', by: 'f1', daysAgo: 1, subject: 'Storia' },
  ],
  'c-ing1': [
    { id: 'd1', name: 'Regole del progetto.pdf', by: 't2', daysAgo: 8, subject: 'Programmazione' },
    { id: 'd2', name: 'Esercizi svolti di Analisi I.pdf', by: 'f3', daysAgo: 3, subject: 'Analisi I' },
    { id: 'd3', name: 'Schema di Fisica I.docx', by: 'f2', daysAgo: 1, subject: 'Fisica I' },
  ],
};

/** Lavori da consegnare al docente (dec. 226). `dueOffset` = giorni da oggi (negativo = scaduto). */
export type DemoAssignment = { id: string; title: string; detail: string; dueOffset: number; subject: string };
export const demoAssignments: Record<string, DemoAssignment[]> = {
  'c-4b': [
    { id: 'w1', title: 'Relazione di laboratorio', detail: 'Esperienza sul moto rettilineo, massimo 3 pagine.', dueOffset: 3, subject: 'Fisica' },
    { id: 'w2', title: 'Tema di Italiano', detail: 'Traccia B: analisi di un testo argomentativo.', dueOffset: 6, subject: 'Italiano' },
  ],
  'c-ing1': [
    { id: 'w1', title: 'Progetto di Programmazione', detail: 'Codice e relazione in un unico PDF.', dueOffset: 5, subject: 'Programmazione' },
    { id: 'w2', title: 'Esercitazione 3 di Geometria', detail: 'Esercizi 1-8 del foglio 3.', dueOffset: 2, subject: 'Geometria' },
  ],
};

/**
 * Corsi della classe (dec. 228), come in Classroom: ognuno con il suo docente e un codice di 6 lettere o cifre per
 * iscriversi. `enrolled` = sei già iscritto; gli altri si trovano solo con il codice o il link.
 */
export type DemoCourse = {
  code: string;
  classId: string;
  name: string;
  teacher: { id: string; name: string };
  look: { theme: 'stripes' | 'watercolor' | 'leopard' | 'plaid' | 'zebra' | 'spots' | 'polka' | 'stars'; color: 'blue' | 'red' | 'yellow' | 'teal' | 'lilac' | 'orange' | 'pink' | 'purple' };
  enrolled: boolean;
};
export const demoCourses: DemoCourse[] = [
  { code: 'PRG7K2', classId: 'c-ing1', name: 'Programmazione', teacher: { id: 't2', name: 'Prof. Rossi' }, look: { theme: 'leopard', color: 'pink' }, enrolled: true },
  { code: 'AN1X7Q', classId: 'c-ing1', name: 'Analisi I', teacher: { id: 't3', name: 'Prof.ssa Conti' }, look: { theme: 'stripes', color: 'blue' }, enrolled: true },
  { code: 'FIS1B9', classId: 'c-ing1', name: 'Fisica I', teacher: { id: 't4', name: 'Prof. Galli' }, look: { theme: 'watercolor', color: 'teal' }, enrolled: true },
  { code: 'GEO4M3', classId: 'c-ing1', name: 'Geometria', teacher: { id: 't5', name: 'Prof.ssa Marino' }, look: { theme: 'plaid', color: 'red' }, enrolled: true },
  { code: 'ENG2B4', classId: 'c-ing1', name: 'Inglese B2', teacher: { id: 't6', name: 'Prof.ssa Neri' }, look: { theme: 'zebra', color: 'lilac' }, enrolled: false },
  { code: 'FIS4B1', classId: 'c-4b', name: 'Fisica', teacher: { id: 't1', name: 'Prof.ssa Bianchi' }, look: { theme: 'stars', color: 'purple' }, enrolled: true },
  { code: 'ITA4B2', classId: 'c-4b', name: 'Italiano', teacher: { id: 't7', name: 'Prof. Ferri' }, look: { theme: 'polka', color: 'orange' }, enrolled: true },
  { code: 'STO4B3', classId: 'c-4b', name: 'Storia', teacher: { id: 't8', name: 'Prof.ssa Greco' }, look: { theme: 'spots', color: 'yellow' }, enrolled: true },
  { code: 'LAT4B4', classId: 'c-4b', name: 'Latino', teacher: { id: 't9', name: 'Prof. Moretti' }, look: { theme: 'stripes', color: 'red' }, enrolled: false },
];

/** Chat di gruppo di una materia della classe (dec. 227), chiave `classe/materia`. `minutesAgo` = minuti fa. */
export type DemoClassMessage = { id: string; from: string; text: string; minutesAgo: number };
export const demoClassChat: Record<string, DemoClassMessage[]> = {
  'c-ing1/Programmazione': [
    { id: 'm1', from: 't2', text: 'Ho caricato le regole del progetto: leggetele prima di venerdì.', minutesAgo: 60 * 26 },
    { id: 'm2', from: 'f1', text: 'Si può fare in coppia?', minutesAgo: 60 * 25 },
    { id: 'm3', from: 't2', text: 'Sì, massimo due persone per gruppo.', minutesAgo: 60 * 24 },
    { id: 'm4', from: 'f3', text: 'Chi è senza gruppo? Io ci sono 🙋', minutesAgo: 35 },
  ],
  'c-ing1/Analisi I': [
    { id: 'm1', from: 'f3', text: 'Ho messo gli esercizi svolti del capitolo 4.', minutesAgo: 60 * 3 },
    { id: 'm2', from: 'f2', text: 'Grazie! Il 7 non mi tornava proprio.', minutesAgo: 60 * 2 },
  ],
  'c-4b/Fisica': [
    { id: 'm1', from: 't1', text: 'Per la relazione basta una foto chiara dei grafici.', minutesAgo: 60 * 5 },
    { id: 'm2', from: 'f4', text: 'Va bene anche scritta a mano?', minutesAgo: 60 * 4 },
  ],
};

/** Profilo (dec. 133): iscrizione, amici (con iniziali finché non ci sono gli avatar), 20 di esempio con il codice dopo #. */
export const demoMe = { joinedYear: 2026 };
export const demoFriends = [
  { id: 'f1', name: 'Marco', initials: 'MR', color: '#2F5DA8', code: '1024' },
  { id: 'f2', name: 'Sofia', initials: 'SP', color: '#B23A48', code: '2718' },
  { id: 'f3', name: 'Luca', initials: 'LB', color: '#2E6B4F', code: '3141' },
  { id: 'f4', name: 'Chiara', initials: 'CF', color: '#C77A2E', code: '4669' },
  { id: 'f5', name: 'Lorenzo', initials: 'LD', color: '#3D5A99', code: '2043' },
  { id: 'f6', name: 'Giorgia', initials: 'GR', color: '#A2405E', code: '2156' },
  { id: 'f7', name: 'Andrea', initials: 'AP', color: '#2F6E5A', code: '2287' },
  { id: 'f8', name: 'Francesca', initials: 'FL', color: '#B0702F', code: '2390' },
  { id: 'f9', name: 'Simone', initials: 'SC', color: '#4E5BA6', code: '2475' },
  { id: 'f10', name: 'Sara', initials: 'SV', color: '#9B3F6E', code: '2531' },
  { id: 'f11', name: 'Gabriele', initials: 'GF', color: '#3A7247', code: '2649' },
  { id: 'f12', name: 'Valentina', initials: 'VB', color: '#B4553A', code: '2802' },
  { id: 'f13', name: 'Nicolò', initials: 'NA', color: '#2D6A8A', code: '2914' },
  { id: 'f14', name: 'Camilla', initials: 'CG', color: '#8E4A9E', code: '3057' },
  { id: 'f15', name: 'Pietro', initials: 'PM', color: '#5F6F2C', code: '3268' },
  { id: 'f16', name: 'Ginevra', initials: 'GT', color: '#A8494A', code: '3392' },
  { id: 'f17', name: 'Edoardo', initials: 'EZ', color: '#365F8F', code: '3485' },
  { id: 'f18', name: 'Anna', initials: 'AR', color: '#9A5A2B', code: '3576' },
  { id: 'f19', name: 'Leonardo', initials: 'LC', color: '#3F7A6A', code: '3690' },
  { id: 'f20', name: 'Noemi', initials: 'NP', color: '#7B4FA8', code: '3813' },
];

/** Altre persone di esempio per Seguiti e Follower (dec. 229), con il codice dopo #. */
export const demoPeople = [
  { id: 'n1', name: 'Alessandro', initials: 'AV', color: '#3B6FB6', code: '1188' },
  { id: 'n2', name: 'Beatrice', initials: 'BC', color: '#9C3D7A', code: '1290' },
  { id: 'n3', name: 'Federico', initials: 'FG', color: '#2F7D6D', code: '1377' },
  { id: 'n4', name: 'Martina', initials: 'MB', color: '#B5602E', code: '1456' },
  { id: 'n5', name: 'Riccardo', initials: 'RM', color: '#5A4FB0', code: '1539' },
  { id: 'n6', name: 'Alice', initials: 'AT', color: '#A3473B', code: '1621' },
  { id: 'n7', name: 'Tommaso', initials: 'TN', color: '#4D7A2E', code: '1704' },
  { id: 'n8', name: 'Greta', initials: 'GS', color: '#2E6B8C', code: '1862' },
];
/** Persone di esempio che ti hanno chiesto l'amicizia (con Giulia e Matteo fanno 40 richieste ricevute). */
export const demoRequests = [
  { id: 'r1', name: 'Emma', initials: 'EB', color: '#2F5DA8', code: '6111' },
  { id: 'r2', name: 'Filippo', initials: 'FL', color: '#B23A48', code: '6208' },
  { id: 'r3', name: 'Ludovica', initials: 'LS', color: '#2E6B4F', code: '6305' },
  { id: 'r4', name: 'Mattia', initials: 'MC', color: '#C77A2E', code: '6402' },
  { id: 'r5', name: 'Rebecca', initials: 'RM', color: '#5A4FB0', code: '6499' },
  { id: 'r6', name: 'Christian', initials: 'CT', color: '#9C3D7A', code: '6596' },
  { id: 'r7', name: 'Arianna', initials: 'AD', color: '#2F7D6D', code: '6693' },
  { id: 'r8', name: 'Daniele', initials: 'DN', color: '#B5602E', code: '6790' },
  { id: 'r9', name: 'Elisa', initials: 'EV', color: '#3B6FB6', code: '6887' },
  { id: 'r10', name: 'Samuele', initials: 'SF', color: '#A3473B', code: '6984' },
  { id: 'r11', name: 'Irene', initials: 'IP', color: '#4D7A2E', code: '7081' },
  { id: 'r12', name: 'Giacomo', initials: 'GZ', color: '#2E6B8C', code: '7178' },
  { id: 'r13', name: 'Vittoria', initials: 'VG', color: '#7A4FB5', code: '7275' },
  { id: 'r14', name: 'Michele', initials: 'MR', color: '#1F7A8C', code: '7372' },
  { id: 'r15', name: 'Bianca', initials: 'BB', color: '#A33B6B', code: '7469' },
  { id: 'r16', name: 'Stefano', initials: 'SL', color: '#5B6B2E', code: '7566' },
  { id: 'r17', name: 'Caterina', initials: 'CS', color: '#2F5DA8', code: '7663' },
  { id: 'r18', name: 'Emanuele', initials: 'EC', color: '#B23A48', code: '7760' },
  { id: 'r19', name: 'Marta', initials: 'MM', color: '#2E6B4F', code: '7857' },
  { id: 'r20', name: 'Jacopo', initials: 'JT', color: '#C77A2E', code: '7954' },
  { id: 'r21', name: 'Benedetta', initials: 'BD', color: '#5A4FB0', code: '8051' },
  { id: 'r22', name: 'Diego', initials: 'DN', color: '#9C3D7A', code: '8148' },
  { id: 'r23', name: 'Nicole', initials: 'NV', color: '#2F7D6D', code: '8245' },
  { id: 'r24', name: 'Antonio', initials: 'AF', color: '#B5602E', code: '8342' },
  { id: 'r25', name: 'Gaia', initials: 'GP', color: '#3B6FB6', code: '8439' },
  { id: 'r26', name: 'Francesco', initials: 'FZ', color: '#A3473B', code: '8536' },
  { id: 'r27', name: 'Asia', initials: 'AG', color: '#4D7A2E', code: '8633' },
  { id: 'r28', name: 'Raffaele', initials: 'RR', color: '#2E6B8C', code: '8730' },
  { id: 'r29', name: 'Ilaria', initials: 'IB', color: '#7A4FB5', code: '8827' },
  { id: 'r30', name: 'Cristian', initials: 'CL', color: '#1F7A8C', code: '8924' },
  { id: 'r31', name: 'Viola', initials: 'VS', color: '#A33B6B', code: '9021' },
  { id: 'r32', name: 'Manuel', initials: 'MC', color: '#5B6B2E', code: '9118' },
  { id: 'r33', name: 'Eleonora', initials: 'EM', color: '#2F5DA8', code: '9215' },
  { id: 'r34', name: 'Paolo', initials: 'PT', color: '#B23A48', code: '9313' },
  { id: 'r35', name: 'Rachele', initials: 'RD', color: '#2E6B4F', code: '9410' },
  { id: 'r36', name: 'Enea', initials: 'EN', color: '#C77A2E', code: '9507' },
  { id: 'r37', name: 'Serena', initials: 'SV', color: '#5A4FB0', code: '9604' },
  { id: 'r38', name: 'Giulio', initials: 'GF', color: '#9C3D7A', code: '9701' },
];
/** Chi segui e chi ti segue (id di demoFriends, delle persone di esempio in state/friends e di demoPeople). */
export const demoFollowing = ['f1', 'f2', 'f3', 'f4', 'p3', 'p4', 'p5', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'];
export const demoFollowers = ['f1', 'f2', 'f3', 'f4', 'p1', 'p2', 'p5', 'n2', 'n3', 'n5', 'n7', 'n8'];

/**
 * Notifiche di esempio (dec. 231) che non nascono da altri dati: appuntamenti dell'Agenda, pagamento dell'abbonamento e
 * news di Gradie. Messaggi e richieste d'amicizia arrivano dai loro stati (messages, friends). Nessun importo: i prezzi
 * di Premium non sono decisi (dec. 42).
 */
export type DemoNotification =
  | { id: string; kind: 'appointment'; minutesAgo: number; agendaId: string }
  | { id: string; kind: 'payment'; minutesAgo: number }
  | { id: string; kind: 'news'; minutesAgo: number; it: { title: string; body: string }; en: { title: string; body: string } };
export const demoNotifications: DemoNotification[] = [
  { id: 'n-a4', kind: 'appointment', minutesAgo: 25, agendaId: 'a4' },
  { id: 'n-a5', kind: 'appointment', minutesAgo: 150, agendaId: 'a5' },
  {
    id: 'n-news1',
    kind: 'news',
    minutesAgo: 60 * 5,
    it: { title: 'Nuovo registro voti', body: 'Medie per materia con i colori dei tuoi quaderni. Lo trovi nel menu.' },
    en: { title: 'New grade book', body: 'Averages by subject in your notebook colours. Find it in the menu.' },
  },
  { id: 'n-pay', kind: 'payment', minutesAgo: 60 * 26 },
  {
    id: 'n-news2',
    kind: 'news',
    minutesAgo: 60 * 24 * 3,
    it: { title: 'ClassRoom è arrivato', body: 'Entra nei corsi con il codice di 6 caratteri e invita i compagni con un link.' },
    en: { title: 'ClassRoom is here', body: 'Join courses with the 6-character code and invite classmates with a link.' },
  },
];

/** Paesi per la bandiera del profilo (codice ISO, nome IT/EN). */
export const demoCountries: { code: string; it: string; en: string }[] = [
  { code: 'IT', it: 'Italia', en: 'Italy' },
  { code: 'AL', it: 'Albania', en: 'Albania' },
  { code: 'RO', it: 'Romania', en: 'Romania' },
  { code: 'MA', it: 'Marocco', en: 'Morocco' },
  { code: 'UA', it: 'Ucraina', en: 'Ukraine' },
  { code: 'CN', it: 'Cina', en: 'China' },
  { code: 'IN', it: 'India', en: 'India' },
  { code: 'PH', it: 'Filippine', en: 'Philippines' },
  { code: 'EG', it: 'Egitto', en: 'Egypt' },
  { code: 'BD', it: 'Bangladesh', en: 'Bangladesh' },
  { code: 'PK', it: 'Pakistan', en: 'Pakistan' },
  { code: 'TN', it: 'Tunisia', en: 'Tunisia' },
  { code: 'SN', it: 'Senegal', en: 'Senegal' },
  { code: 'NG', it: 'Nigeria', en: 'Nigeria' },
  { code: 'PE', it: 'Perù', en: 'Peru' },
  { code: 'EC', it: 'Ecuador', en: 'Ecuador' },
  { code: 'BR', it: 'Brasile', en: 'Brazil' },
  { code: 'ES', it: 'Spagna', en: 'Spain' },
  { code: 'FR', it: 'Francia', en: 'France' },
  { code: 'DE', it: 'Germania', en: 'Germany' },
  { code: 'GB', it: 'Regno Unito', en: 'United Kingdom' },
  { code: 'US', it: 'Stati Uniti', en: 'United States' },
  { code: 'MD', it: 'Moldavia', en: 'Moldova' },
  { code: 'PL', it: 'Polonia', en: 'Poland' },
  { code: 'CH', it: 'Svizzera', en: 'Switzerland' },
  { code: 'SM', it: 'San Marino', en: 'San Marino' },
];

/** Emoji della bandiera da un codice ISO a 2 lettere. */
export const flagEmoji = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

// ——— Onboarding (modulo 01). Estratti dimostrativi: l'elenco vero viene da MIM e USTAT (dec. 86). ———

export type DemoInstitution = { id: string; name: string; city: string; kind: 'superiori' | 'universita' };

export const demoInstitutions: DemoInstitution[] = [
  { id: 'i1', name: 'Liceo Scientifico G. Galilei', city: 'Milano (MI)', kind: 'superiori' },
  { id: 'i2', name: 'Liceo Classico Dante Alighieri', city: 'Roma (RM)', kind: 'superiori' },
  { id: 'i3', name: 'IIS Leonardo da Vinci', city: 'Firenze (FI)', kind: 'superiori' },
  { id: 'i4', name: 'ITIS Enrico Fermi', city: 'Napoli (NA)', kind: 'superiori' },
  { id: 'i5', name: 'Liceo Linguistico A. Manzoni', city: 'Torino (TO)', kind: 'superiori' },
  { id: 'i6', name: 'IPSIA Galileo Ferraris', city: 'Palermo (PA)', kind: 'superiori' },
  { id: 'u1', name: 'Università di Bologna', city: 'Bologna (BO)', kind: 'universita' },
  { id: 'u2', name: 'Politecnico di Milano', city: 'Milano (MI)', kind: 'universita' },
  { id: 'u3', name: 'Sapienza Università di Roma', city: 'Roma (RM)', kind: 'universita' },
  { id: 'u4', name: 'Università di Padova', city: 'Padova (PD)', kind: 'universita' },
  { id: 'u5', name: 'Accademia di Belle Arti di Brera', city: 'Milano (MI)', kind: 'universita' },
  { id: 'u6', name: 'Conservatorio G. Verdi', city: 'Torino (TO)', kind: 'universita' },
];

export const demoTracks = ['Liceo scientifico', 'Liceo classico', 'Liceo linguistico', 'Liceo delle scienze umane', 'Liceo artistico', 'Istituto tecnico', 'Istituto professionale'];

export const demoDegreeTypes = ['Laurea triennale', 'Laurea magistrale', 'Ciclo unico', 'Diploma AFAM'];

export const demoSplits = {
  superiori: ['Trimestre', 'Quadrimestre'],
  universita: ['Semestri', 'Annuale'],
};

export const demoSubjects = {
  superiori: ['Italiano', 'Matematica', 'Inglese', 'Storia', 'Filosofia', 'Fisica', 'Scienze', 'Latino', 'Arte', 'Scienze motorie'],
  universita: ['Analisi I', 'Fisica I', 'Programmazione', 'Geometria', 'Inglese B2'],
};

/** Chiave dimostrativa per l'app di autenticazione (TOTP, base32). */
export const demoTotpSecret = 'JBSWY3DPEHPK3PXP';
export const demoRecoveryCodes = ['4F7K-92QX', 'M2PD-81ZT', 'R9WC-37HB', 'J6LN-05EV', 'T3YA-64GU', 'B8SK-29MF', 'Q1XE-73DR', 'H5VO-48NC'];

/** Media dal registro voti personale (dec. 26: solo medie, nessuna previsione). */
export const demoGrades = { average: '7,8', count: 14 };

/** Note dimostrative della schermata Attività (dec. 109). */
export type DemoNote = { id: string; title: string; subject: string; edited: string; tint: TintName; cover?: string | null };

export const demoNotes: DemoNote[] = [
  { id: 'n1', title: 'Derivate e limiti', subject: 'Analisi I', edited: 'Oggi, 09:12', tint: 'lesson', cover: '#2F5DA8' },
  { id: 'n2', title: 'Puntatori e memoria', subject: 'Programmazione', edited: 'Ieri', tint: 'activity', cover: '#B23A48' },
  { id: 'n3', title: 'Moto rettilineo uniforme', subject: 'Fisica I', edited: '18 nov', tint: 'official', cover: '#2E6B4F' },
  { id: 'n4', title: 'Vettori e forze', subject: 'Fisica I', edited: '15 nov', tint: 'official', cover: '#C77A2E' },
  { id: 'n5', title: 'Funzioni esponenziali', subject: 'Analisi I', edited: '12 nov', tint: 'lesson', cover: '#5B4B9A' },
];
