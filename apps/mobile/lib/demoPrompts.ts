export type Prompt = { id: string; stage: string; question_en: string; question_hi?: string; question?: string; follow_ups?: string[]; is_custom?: boolean; };

/** Offline/sample questions: 4 per life section so every section is rich even before the API responds. */
export const DEMO_PROMPTS: Prompt[] = [
  {
    "id": "childhood-1",
    "stage": "childhood",
    "question": "Tell me about the house you grew up in. What did it smell like in the morning?",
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
    "stage": "childhood",
    "question": "What is your earliest memory — the very first scene you can still see?",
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
    "stage": "childhood",
    "question": "Who was your best friend as a child, and what mischief did you get into together?",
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
    "stage": "childhood",
    "question": "What game did you play till it got dark, and who called you back home?",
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
    "stage": "family",
    "question": "Tell me about your mother — not as a mother, but as a person. What made her laugh?",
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
    "stage": "family",
    "question": "What is one thing your father never said out loud, but you understood anyway?",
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
    "stage": "family",
    "question": "Which relative was the storyteller of the family? Tell me one of their stories.",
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
    "stage": "family",
    "question": "What food from home do you still crave, and who made it best?",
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
    "stage": "school",
    "question": "Tell me about a teacher who changed something in you.",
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
    "stage": "school",
    "question": "What were you famous — or infamous — for in school?",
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
    "stage": "school",
    "question": "Describe your walk or ride to school. Who was with you?",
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
    "stage": "school",
    "question": "Was there a subject you hated, and a moment it suddenly made sense — or never did?",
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
    "stage": "youth",
    "question": "When did you first feel like an adult — what happened that day?",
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
    "stage": "youth",
    "question": "Tell me about your first salary or first money you earned yourself. What did you buy?",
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
    "stage": "youth",
    "question": "What dream did you quietly give up, and do you still think about it?",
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
    "stage": "youth",
    "question": "Tell me about a journey you took alone that changed you.",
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
    "stage": "work",
    "question": "Tell me about your first job — the first day, the first mistake, the first praise.",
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
    "stage": "work",
    "question": "What is the hardest you have ever worked, and was it worth it?",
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
    "stage": "work",
    "question": "Tell me about a boss or mentor who shaped how you work today.",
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
    "stage": "work",
    "question": "Was there a moment you almost quit everything? What stopped you?",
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
    "stage": "love",
    "question": "How did you meet your partner? Tell it like a film scene.",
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
    "stage": "love",
    "question": "What is a small, ordinary moment with your loved one you wish you could live again?",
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
    "stage": "love",
    "question": "Tell me about a fight that made the relationship stronger.",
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
    "stage": "love",
    "question": "What does love mean to you now, compared to when you were twenty?",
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
    "stage": "struggles",
    "question": "Tell me about the hardest year of your life. How did you get through it?",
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
    "stage": "struggles",
    "question": "Have you ever lost someone who changed the shape of your days?",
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
    "stage": "struggles",
    "question": "Was there a time money was truly tight? What did you learn to live without?",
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
    "stage": "struggles",
    "question": "What failure still stings — and what did it quietly build in you?",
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
    "stage": "turning_points",
    "question": "What is the one decision that split your life into 'before' and 'after'?",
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
    "stage": "turning_points",
    "question": "Tell me about a stranger who helped you at exactly the right moment.",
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
    "stage": "turning_points",
    "question": "Was there a phone call, a letter, or a piece of news that changed everything?",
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
    "stage": "turning_points",
    "question": "If you could relive one single day exactly as it was, which day?",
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
    "stage": "wisdom",
    "question": "What do you know now that you wish someone had told you at twenty?",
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
    "stage": "wisdom",
    "question": "What should your grandchildren know about the world you grew up in?",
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
    "stage": "wisdom",
    "question": "What are you still curious about? What do you still want to learn?",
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
    "stage": "wisdom",
    "question": "How do you want to be remembered — in one honest sentence?",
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
