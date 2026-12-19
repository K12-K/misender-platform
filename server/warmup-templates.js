// 100 short, plain, conversational emails for warm-up. Each line is "subject|text".
// A greeting and a sign-off are picked at random when an email is built, so the same line never looks identical twice.
const LINES = `Quick hello|Hope your week is going well. Just wanted to check in and see how things are on your side.
How have you been?|It has been a while since we last spoke. How are things going lately?
Checking in|Just dropping a quick note to say hi. Let me know if you have a few minutes to catch up this week.
Long time|I was thinking about you today and thought I would say hello. How is everything?
Hope you're doing well|Hope you and the family are doing well. Let me know when you are free for a quick call.
Weekend plans?|Any plans for the weekend? I am thinking of taking it easy this time.
Catching up soon?|We should catch up over a call sometime this week. Let me know what works for you.
Happy Monday|Wishing you a smooth start to the week. Talk soon.
Friday check-in|Almost the weekend. Hope the week treated you well. Any plans?
Just saying hi|Nothing urgent, just saying hello and hoping all is well.
Thinking of you|Hope everything is going smoothly. Drop me a line when you get a moment.
Good morning|Hope you have a productive day ahead. Speak soon.
Warm wishes|Wishing you and your family a happy and peaceful time ahead. Take care.
How is work going?|How is work going these days? I would love to hear what you have been up to.
Quick update?|Could you share a short update when you get a chance? No rush at all.
Document you asked for|I will send over the document you asked for by tomorrow. Please let me know if anything else is needed.
Notes from our discussion|Thanks for the discussion today. I have jotted down a few notes and will share them shortly.
Can you review this?|When you have time, could you take a quick look at the plan we discussed? Your feedback would help.
Small request|Could you please confirm the details we talked about yesterday? A short reply is enough.
Following up|Just following up on my earlier message. Let me know if you had a chance to look at it.
Timeline question|Do you have a rough timeline in mind for this? It will help me plan my week.
Agenda for the meeting|I am putting together a short agenda for our meeting. Is there anything you would like to add?
Thanks for your help|Thank you for your help earlier. It made things much easier on my end.
Quick question about the schedule|Is the schedule we discussed still fine for you, or should we move it a little?
Confirming our plan|Just confirming that we are on for the plan we discussed. Please let me know if anything has changed.
Project status|How is the project coming along? Happy to help if there is anything you need from me.
Need your input|I would appreciate your input on a small decision. Do you have five minutes later today?
Draft is ready|The first draft is ready. I will share it once I have double checked a few things.
Receipt confirmation|Please confirm that you received my last email. I want to make sure it did not get missed.
Updated numbers|I have updated the numbers we spoke about. Let me know if they look right to you.
Re: our conversation|Thank you for taking the time to talk. I found it very useful and will act on your suggestions.
Reminder for tomorrow|A small reminder about tomorrow. Please let me know if the timing is still good for you.
Next steps|I think the next step is to finalise the details. Does that sound right to you?
Feedback welcome|I would love to hear your thoughts on the approach we are considering. Honest feedback is welcome.
One more thing|One more thing I forgot to mention earlier. Can we talk about it briefly this week?
Are you free this week?|Are you free for a short call this week? Any evening works for me.
Rescheduling|I might have to move our meeting by an hour. Would that be okay for you?
Lunch sometime?|We should plan a lunch sometime soon. Let me know which day suits you.
Call tomorrow?|Would tomorrow afternoon work for a quick call? I will keep it short.
Time to talk|When would be a good time to talk? I am flexible through the week.
Meeting confirmed|This is to confirm our meeting. I will be there a few minutes early.
Running late|I am running a few minutes behind schedule. Sorry about that, I will join as soon as I can.
Next week availability|How does your next week look? I would like to set up a time that suits both of us.
Quick sync|Can we do a quick sync before the end of the day? Ten minutes should be enough.
Evening call|I am free after 6 in the evening if you would like to talk. Let me know.
Date works for me|The date you suggested works for me. Please go ahead and book it.
Sorry, need to move|Something came up and I need to move our plan to later. Is the day after fine?
Morning slot?|Do you have a free slot in the morning? I would like to get this done early.
Heads up for Saturday|Just a heads up that I will be around on Saturday if you would like to meet.
Pick a day|Pick any day that suits you this week and I will adjust my schedule around it.
Need a quick suggestion|I am looking for a good book to read. Any suggestions?
Advice on laptops|I am planning to buy a new laptop. Do you have a brand you would recommend?
Good place to eat?|Do you know a good restaurant for a family dinner? Looking for something quiet.
Travel recommendation|I am planning a short trip next month. Do you know any nice places worth visiting?
Which phone do you use?|How is your phone holding up? I am thinking of changing mine and would like your opinion.
Any tips?|Do you have any tips for managing time better? I seem to run out of hours lately.
Software question|Which note taking app do you prefer? I want to organise things better.
Recommend a course?|Can you recommend a good online course for improving communication skills?
Fitness routine|How do you stay consistent with exercise? I have been struggling to build a routine.
Podcast suggestions|Any podcasts you enjoy? I have a lot of travel time and need something good to listen to.
Question about the weather|Is it raining on your side as well? It has been unpredictable here all week.
Where did you buy it?|Where did you get that bag you mentioned? I liked the design.
Best time to visit|What is the best time of year to visit your city? Thinking of coming over.
Photography advice|What camera would you suggest for a beginner? I would like to start with a small budget.
Quick poll|Tea or coffee in the morning? We are having a small debate here.
Thank you|Thanks again for your support. I really appreciate it.
Great meeting you|It was great meeting you. Let us stay in touch.
Congratulations|Congratulations on the good news. Really happy for you.
Thanks for the update|Thanks for the update. Everything is clear now.
Appreciate the quick reply|Thanks for getting back so quickly. That helped a lot.
Sharing a small update|Things are going well on my side. Work has been busy but in a good way.
Good news|I have some good news to share. Let me know when you are free and I will tell you all about it.
Birthday wishes|Wishing you a very happy birthday. Hope you have a wonderful day.
Well done|Well done on finishing that. It must feel great.
Interesting article|I read something interesting about time management today. Will tell you more when we speak.
Thanks for yesterday|Thanks for your time yesterday. It was good to catch up.
Glad it worked out|Glad everything worked out in the end. Thanks for being patient.
Remember this?|I found an old photo from our trip and it made me smile. We should plan another one.
Noted|Noted, thank you. I will take care of it on my side.
All good here|All good here. Just a busy season. Hope things are calm on your side.
Out of office next week|I will be away for a couple of days next week. If anything is urgent, please let me know before then.
Small favour|Could you do me a small favour when you have time? I will explain over a call.
Welcome back|Hope the trip was good. Looking forward to hearing about it.
Have you seen this?|Have you seen the latest update on this? I would like to know what you think.
Traffic today|Traffic was terrible this morning. How was your commute?
Planning ahead|I am planning the next few weeks. Let me know if there is anything you want me to keep in mind.
Quick clarification|Could you clarify one point from our last conversation? I want to be sure I understood it right.
Any news?|Any news from your side? I have been waiting to hear how it went.
Please share your address|Could you share your current address? I would like to send something over.
Looking forward|Looking forward to our conversation. I think it will be useful for both of us.
Busy week|It has been a busy week for me. How about you? Hope you found some time to rest.
Sorry for the delay|Sorry for the late reply. It has been hectic. I will get back to you properly soon.
Thanks for the reminder|Thanks for the reminder. I had completely forgotten about it.
Few questions|I have a couple of small questions. Are you free for a short chat later today?
Ideas for next month|I have been thinking about a few ideas for next month. Would you be open to discussing them?
Good luck|Good luck for tomorrow. I am sure it will go well.
Safe travels|Safe travels. Let me know once you reach.
Resend the file?|Could you resend the file from last week? I seem to have misplaced it.
Confirm when free|Please confirm when you are free and we can finalise this. No hurry.
Have a great day|That is all from me for now. Have a great day ahead.`;
export const TEMPLATES = LINES.split('\n').map(l => l.split('|'));
const pick = a => a[Math.floor(Math.random() * a.length)];
// Builds one email from a template: random greeting, the text, and a sometimes-present sign-off.
export const buildWarmEmail = i => {
  const [subject, text] = TEMPLATES[i];
  return { subject, body: `${pick(['Hi,', 'Hello,', 'Hey,', 'Hi there,'])}\n\n${text}${Math.random() < 0.6 ? `\n\n${pick(['Thanks', 'Regards', 'Best', 'Take care', 'Cheers'])}` : ''}` };
};
