"use strict";

/* ==========================================================
   Configuration
   ========================================================== */

// Practice paragraphs. Plain ASCII punctuation only, so every character
// can be typed on a standard keyboard (no curly quotes or long dashes).
const PARAGRAPHS = [
    "The quick brown fox jumps over the lazy dog.",
    "Could you send me the report before Friday, or will Monday work just as well?",
    "She wasn't sure if the meeting started at 9:00 or 9:30, so she arrived early.",
    "Practice makes progress, not perfection, and small daily gains add up faster than you think.",
    "It's raining again, but the forecast says it should clear up by this afternoon.",
    "He typed the address twice to make sure there were no missing numbers or letters.",
    "Twenty-three students submitted their assignments, while four asked for an extension.",
    "Don't forget to save your work before closing the browser tab, just in case.",
    "The coffee shop on the corner opens at 7 a.m. and closes at 8 p.m. on weekdays.",
    "Typing fast is useful, but typing accurately is what actually saves you time.",
];

const TIMER_TICK_MS = 10;
const MS_PER_HUNDREDTH = 10;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const HUNDREDTHS_PER_SECOND = 100;
const SECONDS_PER_MINUTE = 60;

const CHARS_PER_WORD = 5;
// WPM is hidden for the first second; one keystroke in 0.1s would otherwise read as 120 WPM.
const MIN_SECONDS_FOR_WPM = 1;

const MAX_HIGH_SCORES = 3;
const HIGH_SCORES_STORAGE_KEY = "typingTest.topScores";
const NOTICE_DURATION_MS = 2500;

// Each status maps to a border color in style.css through [data-status="..."].
const TestStatus = Object.freeze({
    IDLE: "idle",         // grey: nothing typed yet
    TYPING: "typing",     // blue: everything typed so far matches
    ERROR: "error",       // orange/red: a typo was detected
    COMPLETE: "complete", // green: the text matches exactly
});

/* ==========================================================
   DOM references and state
   ========================================================== */

const testWrapper = document.querySelector(".test-wrapper");
const testArea = document.querySelector("#test-area");
const originTextElement = document.querySelector("#origin-text p");
const resetButton = document.querySelector("#reset");
const theTimer = document.querySelector(".timer");
const wpmDisplay = document.querySelector("#wpm");
const errorCountDisplay = document.querySelector("#error-count");
const highScoresList = document.querySelector("#high-scores-list");
const noticeElement = document.querySelector("#notice");

const testState = {
    originText: "",
    paragraphIndex: -1,
    status: TestStatus.IDLE,
    startTime: 0,
    elapsedMs: 0,
    timerId: null,
    errorCount: 0,
};

let noticeTimeoutId = null;

/* ==========================================================
   Timer
   ========================================================== */

// Add leading zero to numbers 9 or below (purely for aesthetics):
function padWithZero(number) {
    return String(number).padStart(2, "0");
}

function formatTime(totalMs) {
    const minutes = Math.floor(totalMs / MS_PER_MINUTE);
    const seconds = Math.floor(totalMs / MS_PER_SECOND) % SECONDS_PER_MINUTE;
    const hundredths = Math.floor(totalMs / MS_PER_HUNDREDTH) % HUNDREDTHS_PER_SECOND;
    return `${padWithZero(minutes)}:${padWithZero(seconds)}:${padWithZero(hundredths)}`;
}

// Run a standard minute/second/hundredths timer:
// Elapsed time is measured from a fixed start timestamp instead of counting
// ticks, because setInterval drifts and slows down in background tabs.
function tickTimer() {
    testState.elapsedMs = performance.now() - testState.startTime;
    theTimer.textContent = formatTime(testState.elapsedMs);
    wpmDisplay.textContent = calculateWpm(testArea.value.length, testState.elapsedMs);
}

// Start the timer:
function startTimer() {
    testState.startTime = performance.now();
    testState.timerId = setInterval(tickTimer, TIMER_TICK_MS);
}

function stopTimer() {
    clearInterval(testState.timerId);
    testState.timerId = null;
}

function isTimerRunning() {
    return testState.timerId !== null;
}

/* ==========================================================
   Live metrics
   ========================================================== */

// Standard formula: (Total Characters / 5) / (Total Seconds / 60)
function calculateWpm(characterCount, elapsedMs) {
    const totalSeconds = elapsedMs / MS_PER_SECOND;
    if (totalSeconds < MIN_SECONDS_FOR_WPM) return 0;

    const words = characterCount / CHARS_PER_WORD;
    const minutes = totalSeconds / SECONDS_PER_MINUTE;
    return Math.round(words / minutes);
}

// A typo is counted once, when the input first goes wrong. Extra keystrokes
// while it is still wrong don't add more; fixing it and slipping again does.
function registerTypo() {
    if (testState.status !== TestStatus.ERROR) {
        testState.errorCount += 1;
        errorCountDisplay.textContent = testState.errorCount;
    }
    setStatus(TestStatus.ERROR);
}

/* ==========================================================
   Input checking and visual feedback
   ========================================================== */

function setStatus(status) {
    testState.status = status;
    testWrapper.dataset.status = status;
}

// Match the text entered with the provided text on the page:
function checkTypedText() {
    const typedText = testArea.value;

    if (typedText === testState.originText) {
        completeTest();
    } else if (testState.originText.startsWith(typedText)) {
        setStatus(TestStatus.TYPING);
    } else {
        registerTypo();
    }
}

function handleTyping() {
    if (testState.status === TestStatus.COMPLETE) return;
    if (!isTimerRunning()) startTimer();
    checkTypedText();
}

function completeTest() {
    tickTimer(); // capture the exact finishing time before the clock stops
    stopTimer();
    setStatus(TestStatus.COMPLETE);
    testArea.readOnly = true;

    recordScore({
        wpm: calculateWpm(testState.originText.length, testState.elapsedMs),
        timeMs: Math.round(testState.elapsedMs),
        errors: testState.errorCount,
    });
}

/* ==========================================================
   Top three scores (localStorage)
   ========================================================== */

function isValidScore(score) {
    return Number.isFinite(score?.wpm) && Number.isFinite(score?.timeMs);
}

// Storage can hold anything (old formats, hand edits, blocked storage),
// so any problem reading it falls back to an empty list.
function loadHighScores() {
    try {
        const storedScores = JSON.parse(localStorage.getItem(HIGH_SCORES_STORAGE_KEY));
        return Array.isArray(storedScores) ? storedScores.filter(isValidScore) : [];
    } catch (error) {
        console.warn("Could not read saved scores:", error);
        return [];
    }
}

function saveHighScores(scores) {
    try {
        localStorage.setItem(HIGH_SCORES_STORAGE_KEY, JSON.stringify(scores));
    } catch (error) {
        console.warn("Could not save scores:", error);
    }
}

// Ranked by WPM rather than raw time because the paragraphs differ in length,
// so WPM is the fair measure of speed. Ties go to the shorter time.
function rankScores(scores) {
    return [...scores]
        .sort((first, second) => second.wpm - first.wpm || first.timeMs - second.timeMs)
        .slice(0, MAX_HIGH_SCORES);
}

function recordScore(newScore) {
    const topScores = rankScores([...loadHighScores(), newScore]);
    saveHighScores(topScores);
    renderHighScores(topScores);

    if (topScores.includes(newScore)) {
        showNotice(`Nice! ${newScore.wpm} WPM made the top three.`);
    }
}

function formatScore({ wpm, timeMs, errors }) {
    const errorLabel = errors === 1 ? "error" : "errors";
    return `${wpm} WPM · ${formatTime(timeMs)} · ${errors} ${errorLabel}`;
}

function createListItem(text, className = "") {
    const listItem = document.createElement("li");
    listItem.textContent = text;
    if (className) listItem.className = className;
    return listItem;
}

function renderHighScores(scores) {
    if (scores.length === 0) {
        const emptyMessage = createListItem("No scores yet. Finish a test to set one!", "high-scores-empty");
        highScoresList.replaceChildren(emptyMessage);
        return;
    }
    highScoresList.replaceChildren(...scores.map((score) => createListItem(formatScore(score))));
}

/* ==========================================================
   Randomization Strategy
   ========================================================== */
// I want a different paragraph every time so the test doesn't get boring.
// Math.random() gives a decimal between 0 and 1, like 0.73. It can be 0
// but never exactly 1.
// I multiply it by how many paragraphs I have (10), so 0.73 becomes 7.3.
// Then Math.floor() chops off the decimal, so 7.3 becomes 7. That gives me
// a spot in my list from 0 to 9. Computers start counting at 0, not 1!
// If it picks the same paragraph that's already on the screen, the loop
// picks again so the button never feels broken.
function pickRandomParagraphIndex(currentIndex) {
    let randomIndex;
    do {
        randomIndex = Math.floor(Math.random() * PARAGRAPHS.length);
    } while (randomIndex === currentIndex && PARAGRAPHS.length > 1);
    return randomIndex;
}

function loadRandomParagraph() {
    testState.paragraphIndex = pickRandomParagraphIndex(testState.paragraphIndex);
    testState.originText = PARAGRAPHS[testState.paragraphIndex];
    originTextElement.textContent = testState.originText;
}

/* ==========================================================
   Paste Prevention
   ========================================================== */
// Shows a little message for a couple of seconds, then hides it again.
// If a new message shows up, clearTimeout cancels the old countdown first
// so the message doesn't disappear too early.
function showNotice(message) {
    noticeElement.textContent = message;
    noticeElement.hidden = false;
    clearTimeout(noticeTimeoutId);
    noticeTimeoutId = setTimeout(() => {
        noticeElement.hidden = true;
    }, NOTICE_DURATION_MS);
}

// Pasting would be cheating, since you could copy the sentence and paste it.
// preventDefault() tells the browser "stop, don't do what you were about
// to do," so the pasted text never shows up in the box.
// Then it shows a message so people know it's on purpose.
function blockPaste(event) {
    event.preventDefault();
    showNotice("Pasting is disabled. Type it out!");
}

// Ctrl+V on Windows/Linux, Cmd+V on Mac (Ctrl+Shift+V is caught too).
function isPasteShortcut(event) {
    return (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v";
}

function handleKeydown(event) {
    if (isPasteShortcut(event)) blockPaste(event);
}

/* ==========================================================
   Reset
   ========================================================== */

// Reset everything:
function resetTest() {
    stopTimer();
    testState.elapsedMs = 0;
    testState.errorCount = 0;
    setStatus(TestStatus.IDLE);

    testArea.value = "";
    testArea.readOnly = false;
    theTimer.textContent = formatTime(0);
    wpmDisplay.textContent = "0";
    errorCountDisplay.textContent = "0";

    loadRandomParagraph();
    testArea.focus();
}

/* ==========================================================
   Event listeners
   ========================================================== */

// Event listeners for keyboard input and the reset button:
testArea.addEventListener("input", handleTyping);
resetButton.addEventListener("click", resetTest);

// Paste prevention covers every route text can arrive by without typing:
// "paste" catches right-click > Paste, Shift+Insert and the Edit menu,
// "keydown" stops the Ctrl/Cmd+V shortcut, and "drop" blocks dragged-in text.
testArea.addEventListener("paste", blockPaste);
testArea.addEventListener("keydown", handleKeydown);
testArea.addEventListener("drop", blockPaste);

resetTest();
renderHighScores(loadHighScores());