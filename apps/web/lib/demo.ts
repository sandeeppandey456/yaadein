export type Prompt = { id: string; slug?: string; stage: string; question_en: string; question_hi: string;
  question?: string; translations?: Record<string, string>; follow_ups: string[] };
export const LANGUAGES = [
  { code: "en", label: "English" }, { code: "hi", label: "हिन्दी" },
  { code: "ta", label: "தமிழ்" }, { code: "te", label: "తెలుగు" },
  { code: "bn", label: "বাংলা" }, { code: "mr", label: "मराठी" },
];
export function promptQuestion(p: Prompt, lang: string) {
  if (lang === "hi") return p.question_hi || p.question_en;
  return p.translations?.[lang] || p.question || p.question_en;
}
export type Chapter = { id: string; stage: string; title: string; summary: string; body: string[] };

export const STAGES = [
  { key: "childhood", label: "Childhood", hindi: "बचपन", icon: "🪁" },
  { key: "family", label: "Family", hindi: "परिवार", icon: "🏠" },
  { key: "school", label: "School Days", hindi: "स्कूल", icon: "🎒" },
  { key: "youth", label: "Youth", hindi: "जवानी", icon: "🌅" },
  { key: "work", label: "Work & Dreams", hindi: "काम और सपने", icon: "🛠️" },
  { key: "love", label: "Love", hindi: "प्यार", icon: "❤️" },
  { key: "struggles", label: "Struggles", hindi: "संघर्ष", icon: "🌧️" },
  { key: "turning_points", label: "Turning Points", hindi: "मोड़", icon: "🧭" },
  { key: "wisdom", label: "Wisdom", hindi: "सीख", icon: "🪔" },
];

export const DEMO_PROMPTS: Prompt[] = [
  {
    "id": "childhood-1",
    "slug": "childhood-1",
    "stage": "childhood",
    "question_en": "Tell me about the house you grew up in. What did it smell like in the morning?",
    "question_hi": "अपने बचपन के घर के बारे में बताइए। सुबह वहाँ कैसी खुशबू आती थी?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "childhood-2",
    "slug": "childhood-2",
    "stage": "childhood",
    "question_en": "What is your earliest memory — the very first scene you can still see?",
    "question_hi": "आपकी सबसे पहली याद क्या है?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "childhood-3",
    "slug": "childhood-3",
    "stage": "childhood",
    "question_en": "Who was your best friend as a child, and what mischief did you get into together?",
    "question_hi": "बचपन में आपका सबसे अच्छा दोस्त कौन था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "childhood-4",
    "slug": "childhood-4",
    "stage": "childhood",
    "question_en": "What game did you play till it got dark, and who called you back home?",
    "question_hi": "आप कौन-सा खेल अंधेरा होने तक खेलते थे?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "family-1",
    "slug": "family-1",
    "stage": "family",
    "question_en": "Tell me about your mother — not as a mother, but as a person. What made her laugh?",
    "question_hi": "अपनी माँ के बारे में बताइए — एक इंसान के रूप में।",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "family-2",
    "slug": "family-2",
    "stage": "family",
    "question_en": "What is one thing your father never said out loud, but you understood anyway?",
    "question_hi": "पिता की कौन-सी बात बिना कहे समझ आ गई?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "family-3",
    "slug": "family-3",
    "stage": "family",
    "question_en": "Which relative was the storyteller of the family? Tell me one of their stories.",
    "question_hi": "परिवार में कहानियाँ कौन सुनाता था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "family-4",
    "slug": "family-4",
    "stage": "family",
    "question_en": "What food from home do you still crave, and who made it best?",
    "question_hi": "घर का कौन-सा खाना आज भी याद आता है?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "school-1",
    "slug": "school-1",
    "stage": "school",
    "question_en": "Tell me about a teacher who changed something in you.",
    "question_hi": "किस शिक्षक ने आपको बदला?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "school-2",
    "slug": "school-2",
    "stage": "school",
    "question_en": "What were you famous — or infamous — for in school?",
    "question_hi": "स्कूल में आप किस बात के लिए जाने जाते थे?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "school-3",
    "slug": "school-3",
    "stage": "school",
    "question_en": "Describe your walk or ride to school. Who was with you?",
    "question_hi": "स्कूल का रास्ता कैसा था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "school-4",
    "slug": "school-4",
    "stage": "school",
    "question_en": "Was there a subject you hated, and a moment it suddenly made sense — or never did?",
    "question_hi": "कौन-सा विषय सबसे कठिन लगता था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "youth-1",
    "slug": "youth-1",
    "stage": "youth",
    "question_en": "When did you first feel like an adult — what happened that day?",
    "question_hi": "पहली बार वयस्क कब महसूस किया?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "youth-2",
    "slug": "youth-2",
    "stage": "youth",
    "question_en": "Tell me about your first salary or first money you earned yourself. What did you buy?",
    "question_hi": "पहली कमाई से क्या खरीदा था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "youth-3",
    "slug": "youth-3",
    "stage": "youth",
    "question_en": "What dream did you quietly give up, and do you still think about it?",
    "question_hi": "कौन-सा सपना छूट गया?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "youth-4",
    "slug": "youth-4",
    "stage": "youth",
    "question_en": "Tell me about a journey you took alone that changed you.",
    "question_hi": "अकेले की गई कौन-सी यात्रा ने आपको बदला?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "work-1",
    "slug": "work-1",
    "stage": "work",
    "question_en": "Tell me about your first job — the first day, the first mistake, the first praise.",
    "question_hi": "पहली नौकरी का पहला दिन कैसा था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "work-2",
    "slug": "work-2",
    "stage": "work",
    "question_en": "What is the hardest you have ever worked, and was it worth it?",
    "question_hi": "सबसे ज़्यादा मेहनत कब की?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "work-3",
    "slug": "work-3",
    "stage": "work",
    "question_en": "Tell me about a boss or mentor who shaped how you work today.",
    "question_hi": "किस मार्गदर्शक ने आपको बनाया?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "work-4",
    "slug": "work-4",
    "stage": "work",
    "question_en": "Was there a moment you almost quit everything? What stopped you?",
    "question_hi": "कभी सब छोड़ने का मन हुआ?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "love-1",
    "slug": "love-1",
    "stage": "love",
    "question_en": "How did you meet your partner? Tell it like a film scene.",
    "question_hi": "अपने जीवनसाथी से कैसे मिले?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "love-2",
    "slug": "love-2",
    "stage": "love",
    "question_en": "What is a small, ordinary moment with your loved one you wish you could live again?",
    "question_hi": "कोई छोटा-सा पल जो फिर जीना चाहेंगे?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "love-3",
    "slug": "love-3",
    "stage": "love",
    "question_en": "Tell me about a fight that made the relationship stronger.",
    "question_hi": "कौन-सी लड़ाई ने रिश्ता मज़बूत किया?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "love-4",
    "slug": "love-4",
    "stage": "love",
    "question_en": "What does love mean to you now, compared to when you were twenty?",
    "question_hi": "अब प्यार का मतलब क्या है?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "struggles-1",
    "slug": "struggles-1",
    "stage": "struggles",
    "question_en": "Tell me about the hardest year of your life. How did you get through it?",
    "question_hi": "ज़िंदगी का सबसे कठिन साल कौन-सा था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "struggles-2",
    "slug": "struggles-2",
    "stage": "struggles",
    "question_en": "Have you ever lost someone who changed the shape of your days?",
    "question_hi": "किसी अपने को खोने का अनुभव?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "struggles-3",
    "slug": "struggles-3",
    "stage": "struggles",
    "question_en": "Was there a time money was truly tight? What did you learn to live without?",
    "question_hi": "जब पैसे की तंगी थी, तब क्या सीखा?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "struggles-4",
    "slug": "struggles-4",
    "stage": "struggles",
    "question_en": "What failure still stings — and what did it quietly build in you?",
    "question_hi": "कौन-सी असफलता आज भी चुभती है?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "turning_points-1",
    "slug": "turning_points-1",
    "stage": "turning_points",
    "question_en": "What is the one decision that split your life into 'before' and 'after'?",
    "question_hi": "वह एक फ़ैसला जिसने ज़िंदगी बदल दी?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "turning_points-2",
    "slug": "turning_points-2",
    "stage": "turning_points",
    "question_en": "Tell me about a stranger who helped you at exactly the right moment.",
    "question_hi": "किस अजनबी ने सही समय पर मदद की?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "turning_points-3",
    "slug": "turning_points-3",
    "stage": "turning_points",
    "question_en": "Was there a phone call, a letter, or a piece of news that changed everything?",
    "question_hi": "वह फ़ोन कॉल या ख़बर जिसने सब बदल दिया?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "turning_points-4",
    "slug": "turning_points-4",
    "stage": "turning_points",
    "question_en": "If you could relive one single day exactly as it was, which day?",
    "question_hi": "कौन-सा एक दिन फिर जीना चाहेंगे?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "wisdom-1",
    "slug": "wisdom-1",
    "stage": "wisdom",
    "question_en": "What do you know now that you wish someone had told you at twenty?",
    "question_hi": "बीस साल की उम्र में क्या जानना चाहिए था?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "wisdom-2",
    "slug": "wisdom-2",
    "stage": "wisdom",
    "question_en": "What should your grandchildren know about the world you grew up in?",
    "question_hi": "पोते-पोतियों को अपने समय के बारे में क्या बताना चाहेंगे?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "wisdom-3",
    "slug": "wisdom-3",
    "stage": "wisdom",
    "question_en": "What are you still curious about? What do you still want to learn?",
    "question_hi": "अब भी क्या सीखना चाहते हैं?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  },
  {
    "id": "wisdom-4",
    "slug": "wisdom-4",
    "stage": "wisdom",
    "question_en": "How do you want to be remembered — in one honest sentence?",
    "question_hi": "आपको कैसे याद किया जाए?",
    "follow_ups": [
      "What happened next?",
      "Who else was there, and what did they say?",
      "What did it feel like in that moment?",
      "Why does this memory still stay with you?"
    ]
  }
];

export const DEMO_CHAPTERS: Chapter[] = [
  { id: "demo-1", stage: "childhood", title: "The House by the Railway Line",
    summary: "Wood smoke, chai, and a father's cycle bell at dawn.",
    body: [
      "The house I grew up in was a small house near the railway line in our town. Every morning my mother would light the chulha, and the whole courtyard smelled of wood smoke and chai.",
      "My father left for the factory before sunrise, and I still remember the sound of his cycle bell fading down the lane. We did not have much, but those mornings — I think they made me who I am.",
      "Even today, when I smell wood smoke somewhere, I am eight years old again, sitting on the steps, waiting for my glass of milk.",
    ] },
  { id: "demo-2", stage: "family", title: "Maa's Laugh",
    summary: "She laughed with her whole shoulders, usually at her own jokes.",
    body: [
      "People remember my mother as a serious woman, always working. But those of us who lived with her knew her laugh — it came from her shoulders first, before any sound.",
      "She would start laughing at her own joke halfway through telling it, and by the end none of us knew what the joke was. We were just laughing because she was.",
    ] },
  { id: "demo-3", stage: "turning_points", title: "The Train to Delhi",
    summary: "One unreserved ticket, and a life split into before and after.",
    body: [
      "I had forty rupees in my pocket and a letter from a cousin I had met twice. The train was six hours late, and in those six hours on the platform, I almost went back home three times.",
      "When it finally came, I climbed in without a reservation and sat by the door the whole way. That night, watching the fields go past in the dark, I decided I would not come back a failure. Everything since has been that promise, kept slowly.",
    ] },
];
