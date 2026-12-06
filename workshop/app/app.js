import { gift } from "../shell/shell.js";

const app = document.getElementById("app");

const wrap = document.createElement("div");
wrap.className = "stack-l";

const head = document.createElement("div");
head.className = "stack-s";
const kicker = document.createElement("p");
kicker.className = "faint";
kicker.textContent = "Still being made";
const title = document.createElement("h1");
title.textContent = gift.title;
head.append(kicker, title);

const empty = document.createElement("div");
empty.className = "empty";
empty.textContent = "This gift is waiting for its maker.";

wrap.append(head, empty);
app.replaceChildren(wrap);
