// Picks the next "first pair" story and writes live.json (committed by the publish workflow).
// Runs inside GitHub Actions hourly and on manual dispatch.
import { writeFileSync } from 'node:fs';

// Illustrative stories written for the campaign concept (not real testimonials).
const stories = [
  { name: 'Riya', age: 9, city: 'Pune', frame: 'The Round in Lenskart Teal', quote: 'The first time I could read the bus number before the bus stopped.' },
  { name: 'Kabir', age: 34, city: 'Bengaluru', frame: 'The Rectangle in Midnight Navy', quote: 'The first time the cricket scoreboard wasn’t a guess.' },
  { name: 'Meher', age: 12, city: 'Jaipur', frame: 'The Cat-Eye in Rose', quote: 'The first time the stars looked like tiny dots instead of fuzzy cotton.' },
  { name: 'Arjun', age: 7, city: 'Kochi', frame: 'The Round in Tortoise', quote: 'The first time I saw that Nani has freckles.' },
  { name: 'Sana', age: 27, city: 'Hyderabad', frame: 'The Wayfarer in Midnight Navy', quote: 'The first time I noticed every tree has its own leaves.' },
  { name: 'Dev', age: 15, city: 'Delhi', frame: 'The Aviator in Gold', quote: 'The first time I could read the board from the back bench.' },
  { name: 'Ananya', age: 41, city: 'Mumbai', frame: 'The Oval in Tortoise', quote: 'The first time the menu didn’t need to be held at arm’s length.' },
  { name: 'Ishaan', age: 10, city: 'Lucknow', frame: 'The Rectangle in Lenskart Teal', quote: 'The first time the football didn’t disappear into the sky.' },
  { name: 'Tara', age: 19, city: 'Chennai', frame: 'The Cat-Eye in Midnight Navy', quote: 'The first film where I didn’t need the subtitles.' },
  { name: 'Vihaan', age: 8, city: 'Ahmedabad', frame: 'The Round in Midnight Navy', quote: 'The first time the hills behind school had an outline.' },
  { name: 'Zoya', age: 23, city: 'Kolkata', frame: 'The Wayfarer in Rose', quote: 'The first time I recognised my friends from across the street.' },
  { name: 'Neel', age: 52, city: 'Indore', frame: 'The Aviator in Midnight Navy', quote: 'The first time my granddaughter’s drawings had details.' },
];

const run = Number(process.env.GITHUB_RUN_NUMBER || 0);
const trigger = process.env.GITHUB_EVENT_NAME || 'local';
// rotate by 15-minute slot so each scheduled run moves to the next story
const slot = Math.floor(Date.now() / (15 * 60 * 1000));
const index = (slot + run) % stories.length;

const out = {
  generatedAt: new Date().toISOString(),
  run,
  trigger,
  publisher: process.env.GITHUB_ACTIONS ? 'GitHub Actions (scheduled agent)' : 'Local build',
  index,
  total: stories.length,
  story: stories[index],
};
writeFileSync(new URL('../live.json', import.meta.url), JSON.stringify(out, null, 2));
console.log(`live.json -> story ${index + 1}/${stories.length} (${out.story.name}), run #${run}, trigger=${trigger}`);
