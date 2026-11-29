# Setup opening: a Hi screen, an introduction, then the chat

Status: approved by the owner on 2026-11-29, built and merged the same day.

## Why

The first setup screen scrolled: Via, the welcome, the route picture, the data notice, two buttons and the message box
did not fit. Via should be met on a screen of its own, like an app's splash screen.

## Scenes

1. **Hi.** Via large and centred: drops in, waves, winks; "Hi, I'm Via". Moves on after about 3 seconds or on a tap.
2. **Introduction.** One screen, no scrolling down to 320 × 568: Via, who it is ("Let's get to know you", an AI assistant;
   the owner removed "not a person or a doctor" on 2026-11-29), the five-part route, one data line with the full notice behind "Details", "Let's start" and "Not now".
3. **Chat.** The setup chat as before; the message box starts here.

## Motion

Browser view transitions, nothing new to install: Via glides and shrinks between scenes, the old scene slides away and
the new content rises in turn. With reduced motion, scenes fade and the Hi screen waits for a tap. A browser without view
transitions switches scenes directly.

## Who sees it

Anyone who has not started setup. Someone resuming goes straight to the chat.

## Data notice

The visible line says answers are saved to the account, some go to an AI provider when chatting, and they can be
deleted. The full text now also names the plan huddle, which sends answers to the provider.

## Not included

A splash when the whole app opens; swipeable introduction cards.
