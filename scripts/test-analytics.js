import { AnalyticsDatabase } from '../mcp/analytics-db.js';

const adb = new AnalyticsDatabase();

adb.recordAnalysis({
  url: 'https://www.err.ee/1610123587/laanemets-reinsalu-puuab-teha-ekreike-valitsust-olles-ise-koige-ummargusem-poliitik',
  title: 'Läänemets: Reinsalu püüab teha EKREIKE valitsust, olles ise kõige ümmargusem poliitik',
  publisher: 'ERR',
  author: 'Mari Peegel, Margus Saar',
  published_date: '2026-08-30',
  keywords: ['poliitika', 'erakorralised valimised', 'opositsioon', 'Isamaa', 'SDE'],
  detections: [
    {
      speaker: 'Lauri Läänemets',
      target: 'Urmas Reinsalu',
      fallacy_slug: 'Ad-Hominem-Abusive',
      fallacy_title_en: 'Ad Hominem (Abusive)',
      fallacy_title_et: 'Ad hominem (solvav)',
      quote: 'Isamaa esimees Urmas Reinsalu, kes on täna poliitikutest kõige ümmargusem mees, räägiks, mis on Isamaa plaan riigi rahanduses ja energeetikas.',
      explanation: 'Halvustava epiteedi kasutamine oponendi argumentide sisulise analüüsi asendamiseks.'
    },
    {
      speaker: 'Lauri Läänemets',
      target: 'Urmas Reinsalu',
      fallacy_slug: 'Poisoning-the-Well',
      fallacy_title_en: 'Poisoning the Well',
      fallacy_title_et: 'Kaevu mürgitamine',
      quote: '...EKREIKEle, mille valitsust praegu siis Reinsalu proovib jõuga moodustada...',
      explanation: 'Oponendi sidumine negatiivse konnotatsiooniga koalitsioonisildiga enne reaalsete kokkulepete sündi.'
    },
    {
      speaker: 'Lauri Läänemets',
      target: 'Urmas Reinsalu',
      fallacy_slug: 'Weak-Analogy',
      fallacy_title_en: 'Weak Analogy',
      fallacy_title_et: 'Vigane võrdlus',
      quote: 'Kaja Kallas ütles samuti kunagi: "Lugege mu huultelt," ja pärast pidid inimesed valitsuse tegevuses pettuma. Urmas Reinsalu püüab praegu teha täpselt sama asja.',
      explanation: 'Ebaadekvaatne võrdlus peaministri konkreetse maksulubaduse murdmise ja opositsiooniliidri üldise kriitika vahel.'
    }
  ]
});

console.log('=== Fallacy Statistics ===');
console.log(JSON.stringify(adb.getFallacyStats(), null, 2));

console.log('\n=== Actor Profile for Lauri Läänemets ===');
console.log(JSON.stringify(adb.getActorStats('Lauri Läänemets'), null, 2));

console.log('\n=== Top Actors ===');
console.log(JSON.stringify(adb.getTopActors(), null, 2));

adb.close();
