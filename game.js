'use strict';

// ── CONSTANTS ────────────────────────────────────────────────────────────────

const NPC_DATA = [
  { name: 'Amos',  color: '#e03a3a', trait: 'aggressive' },
  { name: 'Dora',  color: '#3de87a', trait: 'honest'     },
  { name: 'Felix', color: '#4ab4f5', trait: 'cautious'   },
  { name: 'Petra', color: '#f5944a', trait: 'deceptive'  },
  { name: 'Ingrid',color: '#b86cf5', trait: 'paranoid'   },
];

const ROLES = ['werewolf', 'seer', 'doctor', 'villager', 'villager', 'villager'];

const ROLE_META = {
  werewolf: { icon: '🐺', label: 'WEREWOLF',  desc: 'Each night, secretly choose a villager to eliminate. Blend in during the day.', color: '#e03a3a' },
  seer:     { icon: '🔮', label: 'SEER',       desc: 'Each night, choose a player to investigate. You learn if they are the werewolf.', color: '#b86cf5' },
  doctor:   { icon: '💉', label: 'DOCTOR',     desc: 'Each night, choose a player to protect. If the werewolf targets them, they survive.', color: '#3de87a' },
  villager: { icon: '🏠', label: 'VILLAGER',   desc: 'Find and vote out the werewolf before they outnumber you.', color: '#4ab4f5' },
};

// ── STATE ────────────────────────────────────────────────────────────────────

let G = {};

function initGame() {
  const roles = shuffle([...ROLES]);
  const players = [
    { idx: 0, name: 'You', color: '#00e5ff', role: roles[0], alive: true, isUser: true, suspicion: 0, voteHistory: [] },
    ...NPC_DATA.map((d, i) => ({
      idx: i + 1, name: d.name, color: d.color, trait: d.trait,
      role: roles[i + 1], alive: true, isUser: false, suspicion: 0, voteHistory: [],
    })),
  ];

  G = {
    players,
    round: 1,
    phase: 'role-reveal',
    nightKill: null,
    nightSaveIdx: null,
    nightCheckIdx: null,
    nightCheckIsWolf: null,
    userNightChoice: null,
    userVoteChoice: null,
    chatMessages: [],
    winner: null,
  };
}

// ── HELPERS ──────────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);
const shuffle = arr => { const a=[...arr]; for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const alive = () => G.players.filter(p => p.alive);
const aliveNonUser = () => alive().filter(p => !p.isUser);
const aliveVillagers = () => alive().filter(p => p.role !== 'werewolf');
const wolves = () => G.players.filter(p => p.role === 'werewolf' && p.alive);
const user = () => G.players[0];

function checkWinCondition() {
  const liveWolves = wolves().length;
  const liveVillagers = alive().filter(p => p.role !== 'werewolf').length;
  if (liveWolves === 0) return 'village';
  if (liveWolves >= liveVillagers) return 'wolf';
  return null;
}

// ── SCREENS ──────────────────────────────────────────────────────────────────

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}

// ── CREWMATE HTML ─────────────────────────────────────────────────────────────

function crewmateHTML(color) {
  return `
    <div class="crewmate" style="--c:${color}">
      <div class="crew-body">
        <div class="crew-visor"></div>
      </div>
      <div class="crew-pack"></div>
      <div class="crew-legs">
        <div class="crew-leg"></div>
        <div class="crew-leg"></div>
      </div>
    </div>
  `;
}

function buildCrewCard(player, opts = {}) {
  const { selectable, showRole, showVotes, votes = 0, isSelected } = opts;
  const card = document.createElement('div');
  card.className = 'crew-card'
    + (player.isUser ? ' you-card' : '')
    + (!player.alive ? ' dead' : '')
    + (selectable && player.alive ? ' selectable' : '')
    + (isSelected ? ' selected' : '');
  card.dataset.idx = player.idx;

  let extra = '';
  if (!player.alive) extra += '<div class="crew-dead-x">✕</div>';
  if (votes > 0) extra += `<div class="vote-bubble">${votes}</div>`;

  let roleTag = '';
  if (showRole) {
    const m = ROLE_META[player.role];
    roleTag = `<div class="crew-role-tag ${player.role === 'werewolf' ? 'known-wolf' : ''}">${m.icon} ${m.label}</div>`;
  }

  card.innerHTML = `
    ${extra}
    ${crewmateHTML(player.color)}
    <div class="crew-name">${player.name}</div>
    ${roleTag}
  `;
  return card;
}

// ── TITLE ─────────────────────────────────────────────────────────────────────

$('btn-play').addEventListener('click', () => {
  initGame();
  showRoleReveal();
});

// ── ROLE REVEAL ───────────────────────────────────────────────────────────────

function showRoleReveal() {
  const u = user();
  const meta = ROLE_META[u.role];

  $('role-icon').textContent = meta.icon;
  $('role-name').textContent = meta.label;
  $('role-name').style.color = meta.color;
  $('role-desc').textContent = meta.desc;
  $('role-card-inner').classList.remove('flipped');
  $('role-card-front').style.borderColor = meta.color;

  showScreen('s-role');
  setTimeout(() => $('role-card-inner').classList.add('flipped'), 600);
}

$('btn-begin').addEventListener('click', () => showNightPhase());

// ── NIGHT PHASE ───────────────────────────────────────────────────────────────

function showNightPhase() {
  const u = user();
  const round = G.round;
  $('night-round-num').textContent = round;

  const grid = $('night-player-grid');
  grid.innerHTML = '';
  G.userNightChoice = null;
  $('btn-confirm-night').disabled = true;

  let heading = '', sub = '';

  if (u.role === 'werewolf' && u.alive) {
    heading = 'THE VILLAGE SLEEPS…';
    sub = 'Choose a villager to eliminate.';
    // Show all alive non-wolf players
    G.players.filter(p => p.alive && p.role !== 'werewolf').forEach(p => {
      const card = buildCrewCard(p, { selectable: true });
      card.addEventListener('click', () => selectNightTarget(card, p.idx));
      grid.appendChild(card);
    });

  } else if (u.role === 'seer' && u.alive) {
    heading = 'YOU OPEN YOUR EYES…';
    sub = 'Choose a player to investigate.';
    G.players.filter(p => p.alive && p.idx !== u.idx).forEach(p => {
      const card = buildCrewCard(p, { selectable: true });
      card.addEventListener('click', () => selectNightTarget(card, p.idx));
      grid.appendChild(card);
    });

  } else if (u.role === 'doctor' && u.alive) {
    heading = 'YOU OPEN YOUR EYES…';
    sub = 'Choose a player to protect tonight.';
    alive().forEach(p => {
      const card = buildCrewCard(p, { selectable: true });
      card.addEventListener('click', () => selectNightTarget(card, p.idx));
      grid.appendChild(card);
    });

  } else {
    // Villager or dead — just wait
    heading = 'NIGHT FALLS OVER BLACKWOOD';
    sub = 'You close your eyes and wait for dawn…';
    $('btn-confirm-night').disabled = false;
    $('btn-confirm-night').textContent = 'WAIT FOR DAWN →';
  }

  $('night-heading').textContent = heading;
  $('night-sub').textContent = sub;
  showScreen('s-night');
}

function selectNightTarget(card, idx) {
  $('night-player-grid').querySelectorAll('.crew-card').forEach(c => c.classList.remove('selected'));
  card.classList.add('selected');
  G.userNightChoice = idx;
  $('btn-confirm-night').disabled = false;
  $('btn-confirm-night').textContent = 'CONFIRM CHOICE →';
}

$('btn-confirm-night').addEventListener('click', resolveNight);

function resolveNight() {
  const u = user();

  // ── Werewolf NPC kills ──
  const npcWolf = G.players.find(p => p.role === 'werewolf' && !p.isUser && p.alive);
  if (u.role === 'werewolf' && u.alive) {
    // User is the wolf — use their pick
    G.nightKill = G.userNightChoice;
  } else if (npcWolf) {
    // NPC wolf picks — prefer seer or doctor targets, otherwise random non-wolf
    const targets = G.players.filter(p => p.alive && p.role !== 'werewolf');
    const priority = targets.find(p => p.role === 'seer' && Math.random() > .5);
    G.nightKill = (priority || pick(targets))?.idx ?? null;
  } else {
    G.nightKill = null;
  }

  // ── Seer NPC or user checks ──
  const npcSeer = G.players.find(p => p.role === 'seer' && !p.isUser && p.alive);
  if (u.role === 'seer' && u.alive && G.userNightChoice !== null) {
    G.nightCheckIdx = G.userNightChoice;
    G.nightCheckIsWolf = G.players[G.userNightChoice].role === 'werewolf';
  } else if (npcSeer) {
    const unchecked = G.players.filter(p => p.alive && p.idx !== npcSeer.idx && !p.isUser);
    const target = pick(unchecked);
    if (target) {
      G.nightCheckIdx = target.idx;
      G.nightCheckIsWolf = target.role === 'werewolf';
      // NPC seer bumps suspicion if wolf found
      if (G.nightCheckIsWolf) {
        G.players[G.nightCheckIdx].suspicion += 3;
      }
    }
  }

  // ── Doctor NPC or user saves ──
  const npcDoctor = G.players.find(p => p.role === 'doctor' && !p.isUser && p.alive);
  if (u.role === 'doctor' && u.alive && G.userNightChoice !== null) {
    G.nightSaveIdx = G.userNightChoice;
  } else if (npcDoctor) {
    // NPC doctor saves random alive player (sometimes themselves)
    G.nightSaveIdx = pick(alive())?.idx ?? null;
  } else {
    G.nightSaveIdx = null;
  }

  // ── Apply kill (unless saved) ──
  let killed = null;
  if (G.nightKill !== null && G.nightKill !== G.nightSaveIdx) {
    G.players[G.nightKill].alive = false;
    killed = G.players[G.nightKill];
  }

  showNightResult(killed);
}

// ── NIGHT RESULT ──────────────────────────────────────────────────────────────

function showNightResult(killed) {
  const u = user();
  let title = 'DAWN BREAKS OVER BLACKWOOD';
  let body = '';

  if (killed) {
    body += `<span class="killed-name">${killed.name}</span> was found at the edge of the village. The werewolf struck in the night.<br/><br/>`;
  } else if (G.nightKill !== null && G.nightKill === G.nightSaveIdx) {
    const savedPlayer = G.players[G.nightSaveIdx];
    body += `The werewolf attacked <span class="saved-name">${savedPlayer.name}</span> last night — but the doctor's medicine saved them.<br/><br/>`;
  } else {
    body += 'The village wakes undisturbed. The werewolf did not strike last night.<br/><br/>';
  }

  // Show seer result only to user-seer
  if (u.role === 'seer' && u.alive && G.nightCheckIdx !== null) {
    const checked = G.players[G.nightCheckIdx];
    if (G.nightCheckIsWolf) {
      body += `<span class="seer-reveal">🔮 Your vision reveals: ${checked.name} IS the werewolf!</span>`;
    } else {
      body += `<span class="seer-reveal">🔮 Your vision reveals: ${checked.name} is innocent.</span>`;
    }
  }

  // Check win after night
  const win = checkWinCondition();
  if (win) {
    G.winner = win;
    $('nresult-title').textContent = title;
    $('nresult-body').innerHTML = body;
    showScreen('s-night-result');
    $('btn-to-day').textContent = 'SEE RESULTS →';
    $('btn-to-day').onclick = showEndScreen;
    return;
  }

  $('nresult-title').textContent = title;
  $('nresult-body').innerHTML = body;
  showScreen('s-night-result');
  $('btn-to-day').textContent = 'ENTER THE VILLAGE →';
  $('btn-to-day').onclick = showDayPhase;
}

// ── DAY PHASE ─────────────────────────────────────────────────────────────────

function showDayPhase() {
  G.userVoteChoice = null;
  G.chatMessages = [];
  $('day-round-num').textContent = G.round;
  $('day-alive-count').textContent = `${alive().length} alive`;

  buildDayPlayerGrid();
  buildNPCChat();

  $('btn-cast-vote').disabled = true;
  showScreen('s-day');
}

function buildDayPlayerGrid() {
  const grid = $('day-player-grid');
  grid.innerHTML = '';
  const u = user();

  G.players.forEach(p => {
    const selectable = p.alive && !p.isUser;
    const card = buildCrewCard(p, { selectable });
    if (selectable) {
      card.addEventListener('click', () => {
        grid.querySelectorAll('.crew-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        G.userVoteChoice = p.idx;
        $('btn-cast-vote').disabled = false;
        $('vote-info') && ($('.vote-info').textContent = `Voting for ${p.name}…`);
      });
    }
    grid.appendChild(card);
  });
}

function buildNPCChat() {
  const chatLog = $('chat-log');
  chatLog.innerHTML = '';

  const messages = generateNPCDialogue();
  let delay = 0;
  messages.forEach(msg => {
    setTimeout(() => {
      const div = document.createElement('div');
      const cls = msg.isWolf ? 'wolf-msg' : msg.isSeer ? 'seer-msg' : msg.isSystem ? 'system-msg' : '';
      div.className = `chat-msg ${cls}`;
      div.innerHTML = `
        <div class="chat-avatar" style="background:${msg.color}"></div>
        <div class="chat-content">
          <div class="chat-sender" style="color:${msg.color}">${msg.sender}</div>
          <div class="chat-text">${msg.text}</div>
        </div>
      `;
      chatLog.appendChild(div);
      chatLog.scrollTop = chatLog.scrollHeight;
    }, delay);
    delay += 400;
  });
}

function generateNPCDialogue() {
  const messages = [];
  const alivePeople = alive();
  const u = user();

  // System: announce start of discussion
  messages.push({ sender: 'VILLAGE SQUARE', color: '#4a5480', isSystem: true, text: `Day ${G.round}. The village gathers to discuss last night's events. Vote to eliminate a suspect.` });

  // NPC seer might share info
  const npcSeer = G.players.find(p => p.role === 'seer' && !p.isUser && p.alive && G.nightCheckIsWolf);
  if (npcSeer && G.nightCheckIdx !== null && G.nightCheckIsWolf) {
    const target = G.players[G.nightCheckIdx];
    messages.push({
      sender: npcSeer.name, color: npcSeer.color, isSeer: true,
      text: `I investigated last night. I have reason to believe ${target.name} is NOT who they claim to be. Vote them out!`,
    });
  }

  // Each living NPC makes a statement
  const livingNPCs = alivePeople.filter(p => !p.isUser);
  livingNPCs.forEach(npc => {
    if (npc === npcSeer) return; // seer already spoke
    const line = getDialogueLine(npc, alivePeople);
    messages.push({ sender: npc.name, color: npc.color, isWolf: npc.role === 'werewolf', text: line });
  });

  // Prompt user
  messages.push({ sender: 'MODERATOR', color: '#4a5480', isSystem: true, text: `It's your turn. Click a suspect above to cast your vote.` });

  return messages;
}

function getDialogueLine(npc, alivePlayers) {
  const others = alivePlayers.filter(p => p.idx !== npc.idx);
  const randomOther = pick(others);

  if (npc.role === 'werewolf') {
    // Deflect
    const lines = [
      `I was in bed all night. ${randomOther.name} looked real nervous this morning though.`,
      `Whoever did this is cold-blooded. I suspect ${randomOther.name} — something's off about them.`,
      `I don't trust ${randomOther.name}. They were acting strange before all this started.`,
      `We should vote out ${randomOther.name}. My gut says it's them.`,
    ];
    return pick(lines);
  }

  const killed = G.players.find(p => !p.alive && G.nightKill === p.idx);
  const saved  = G.nightKill !== null && G.nightKill === G.nightSaveIdx;

  if (npc.trait === 'aggressive') {
    return killed
      ? `${killed.name} is gone because we were too slow yesterday. We need to vote NOW — I'm pointing at ${randomOther.name}.`
      : `I say we stop talking and just vote. ${randomOther.name}, you've been too quiet.`;
  }
  if (npc.trait === 'cautious') {
    return killed
      ? `We can't afford another wrong vote. Let's think about who benefits from ${killed.name} being gone.`
      : `Something doesn't add up. I'm watching everyone carefully.`;
  }
  if (npc.trait === 'honest') {
    return killed
      ? `This is awful. I think ${randomOther.name} might know more than they're letting on.`
      : `I don't know who to trust anymore. Let's hear everyone out.`;
  }
  if (npc.trait === 'deceptive') {
    return `I had a weird feeling about ${randomOther.name} before all this. Just saying.`;
  }
  if (npc.trait === 'paranoid') {
    return killed
      ? `We're all suspects! Even YOU! But right now I'm most suspicious of ${randomOther.name}.`
      : `The werewolf is smart. They're hiding in plain sight. Maybe it's ${randomOther.name}?`;
  }
  return `I'm not sure, but ${randomOther.name} seems suspicious to me.`;
}

// ── VOTING ────────────────────────────────────────────────────────────────────

$('btn-cast-vote').addEventListener('click', resolveVote);

function resolveVote() {
  // Tally votes
  const voteTally = {}; // idx -> count

  // User vote
  if (G.userVoteChoice !== null) {
    voteTally[G.userVoteChoice] = (voteTally[G.userVoteChoice] || 0) + 1;
    G.players[G.userVoteChoice].suspicion++;
  }

  // NPC votes
  const npcSeer = G.players.find(p => p.role === 'seer' && !p.isUser && p.alive);

  alive().filter(p => !p.isUser).forEach(npc => {
    const target = getNPCVoteTarget(npc, npcSeer);
    if (target !== null) {
      voteTally[target] = (voteTally[target] || 0) + 1;
      G.players[target].suspicion++;
      npc.voteHistory.push(target);
    }
  });

  // Find highest voted player
  let maxVotes = 0;
  let eliminated = null;
  Object.entries(voteTally).forEach(([idx, count]) => {
    if (count > maxVotes && G.players[idx].alive) {
      maxVotes = count;
      eliminated = parseInt(idx);
    }
  });

  // Tie: random among tied
  if (eliminated === null) {
    eliminated = pick(alive().filter(p => !p.isUser))?.idx ?? null;
  }

  // Show votes briefly on cards
  showVoteResults(voteTally, eliminated);
}

function getNPCVoteTarget(npc, npcSeer) {
  const candidates = alive().filter(p => p.idx !== npc.idx);

  // Werewolf NPC votes for highest-suspicion non-wolf
  if (npc.role === 'werewolf') {
    const nonWolves = candidates.filter(p => p.role !== 'werewolf');
    return (nonWolves.sort((a, b) => b.suspicion - a.suspicion)[0] || pick(nonWolves))?.idx ?? null;
  }

  // Seer NPC votes for confirmed wolf
  if (npc.role === 'seer' && npc === npcSeer && G.nightCheckIsWolf && G.nightCheckIdx !== null) {
    const wolf = G.players[G.nightCheckIdx];
    if (wolf.alive) return wolf.idx;
  }

  // Others: weighted by suspicion + some randomness
  const weights = candidates.map(p => ({ idx: p.idx, w: p.suspicion + Math.random() * 2 }));
  weights.sort((a, b) => b.w - a.w);
  return weights[0]?.idx ?? null;
}

function showVoteResults(tally, eliminatedIdx) {
  // Re-render grid with vote bubbles
  const grid = $('day-player-grid');
  grid.innerHTML = '';
  G.players.forEach(p => {
    const votes = tally[p.idx] || 0;
    const card = buildCrewCard(p, { showVotes: true, votes });
    grid.appendChild(card);
  });

  // Eliminate after short pause
  setTimeout(() => {
    if (eliminatedIdx !== null) {
      G.players[eliminatedIdx].alive = false;
    }
    showVoteResultScreen(eliminatedIdx, tally);
  }, 1200);
}

// ── VOTE RESULT SCREEN ────────────────────────────────────────────────────────

function showVoteResultScreen(eliminatedIdx, tally) {
  if (eliminatedIdx === null) {
    $('vresult-icon').textContent = '🤷';
    $('vresult-title').textContent = 'NO CONSENSUS';
    $('vresult-body').innerHTML = 'The village could not agree. No one was eliminated today.';
    $('role-reveal-box').innerHTML = '';
    $('btn-next-night').textContent = 'NIGHT FALLS →';
    showScreen('s-vote-result');
    G.round++;
    checkAndContinue();
    return;
  }

  const elim = G.players[eliminatedIdx];
  const meta = ROLE_META[elim.role];
  const isWolf = elim.role === 'werewolf';
  const votesFor = tally[eliminatedIdx] || 0;

  $('vresult-icon').textContent = isWolf ? '🐺' : '💀';
  $('vresult-title').textContent = isWolf ? 'WEREWOLF FOUND!' : 'INNOCENT ELIMINATED';
  $('vresult-title').style.color = isWolf ? 'var(--green)' : 'var(--wolf-red)';

  $('vresult-body').innerHTML = `<b style="color:${elim.color}">${elim.name}</b> was voted out with ${votesFor} vote${votesFor !== 1 ? 's' : ''}.`;

  $('role-reveal-box').innerHTML = `
    They were a <strong>${meta.icon} ${meta.label}</strong>.
    ${isWolf ? '<br/><span class="was-wolf">The village was right!</span>' : '<br/>They were innocent. The wolf still walks free.'}
  `;

  G.round++;
  const win = checkWinCondition();
  if (win) {
    G.winner = win;
    $('btn-next-night').textContent = 'SEE RESULTS →';
    $('btn-next-night').onclick = showEndScreen;
  } else {
    $('btn-next-night').textContent = 'NIGHT FALLS →';
    $('btn-next-night').onclick = () => {
      G.nightKill = null;
      G.nightSaveIdx = null;
      G.nightCheckIdx = null;
      G.nightCheckIsWolf = null;
      G.userNightChoice = null;
      showNightPhase();
    };
  }

  showScreen('s-vote-result');
}

function checkAndContinue() {
  const win = checkWinCondition();
  if (win) {
    G.winner = win;
    $('btn-next-night').textContent = 'SEE RESULTS →';
    $('btn-next-night').onclick = showEndScreen;
  }
}

// ── END SCREEN ────────────────────────────────────────────────────────────────

function showEndScreen() {
  const isVillageWin = G.winner === 'village';

  $('end-icon').textContent = isVillageWin ? '🏆' : '🐺';
  $('end-title').textContent = isVillageWin ? 'VILLAGE WINS' : 'WEREWOLF WINS';
  $('end-title').style.color = isVillageWin ? 'var(--green)' : 'var(--wolf-red)';

  if (isVillageWin) {
    $('end-sub').textContent = 'All werewolves have been found. Blackwood is safe!';
  } else {
    $('end-sub').textContent = 'The werewolf now outnumbers the village. The night belongs to them.';
  }

  // Final roles reveal
  const rolesContainer = $('final-roles');
  rolesContainer.innerHTML = '';
  G.players.forEach(p => {
    const meta = ROLE_META[p.role];
    const card = document.createElement('div');
    card.className = 'final-role-card';
    card.innerHTML = `
      ${crewmateHTML(p.color)}
      <div class="frc-name">${p.name}</div>
      <div class="frc-icon">${meta.icon}</div>
      <div class="frc-role frc-${p.role}">${meta.label}</div>
    `;
    rolesContainer.appendChild(card);
  });

  showScreen('s-end');
}

$('btn-replay').addEventListener('click', () => {
  initGame();
  showRoleReveal();
});

// ── BOOT ─────────────────────────────────────────────────────────────────────

showScreen('s-title');
