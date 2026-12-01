export type Tone = 'neutral' | 'blue' | 'green' | 'red' | 'amber'
export type Label = { text: string; tone: Tone }
export type Activity = { id: string; title: string; description: string; tone: Tone; time: string }
export type Message = { id: string; role: 'buyer' | 'supplier' | 'system'; text: string }
