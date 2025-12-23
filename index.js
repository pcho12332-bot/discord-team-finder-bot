require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  REST,
  Routes
} = require('discord.js');

/* ===============================
   기본 설정
================================ */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

/* 팀 데이터 저장소 */
const teams = new Map();

/* ===============================
   슬래시 명령어 등록 (서버 전용)
================================ */
client.once(Events.ClientReady, async () => {
  console.log(`${client.user.tag} 로그인 완료`);

  const commands = [
    new SlashCommandBuilder()
      .setName('팀찾기')
      .setDescription('팀원을 모집합니다')
      .addStringOption(opt =>
        opt.setName('게임')
          .setDescription('게임 이름 (예: 배틀그라운드)')
          .setRequired(true)
      )
      .addStringOption(opt =>
        opt.setName('모드')
          .setDescription('게임 모드 (듀오, 스쿼드 등)')
          .setRequired(true)
      )
      .addIntegerOption(opt =>
        opt.setName('모집인원')
          .setDescription('총 모집 인원')
          .setRequired(true)
      )
      .toJSON()
  ];

  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(
      client.user.id,
      process.env.GUILD_ID
    ),
    { body: commands }
  );

  console.log('슬래시 명령어 (서버 전용) 등록 완료');
});

/* ===============================
   인터랙션 처리
================================ */
client.on(Events.InteractionCreate, async interaction => {

  /* 1️⃣ 팀 생성 */
  if (interaction.isChatInputCommand() && interaction.commandName === '팀찾기') {
    const game = interaction.options.getString('게임');
    const mode = interaction.options.getString('모드');
    const max = interaction.options.getInteger('모집인원');
    const leader = interaction.user;

    const voice = interaction.member.voice.channel;
    if (!voice) {
      return interaction.reply({
        content: '❌ 음성채널에 먼저 들어가 주세요!',
        ephemeral: true
      });
    }

    const team = {
      game,
      mode,
      max,
      leaderId: leader.id,
      members: [leader.id],
      voiceId: voice.id,
      guildId: interaction.guild.id
    };

    const joinBtn = new ButtonBuilder()
      .setCustomId('join')
      .setLabel('✅ 참가하기')
      .setStyle(ButtonStyle.Success);

    const leaveBtn = new ButtonBuilder()
      .setCustomId('leave')
      .setLabel('❌ 나가기')
      .setStyle(ButtonStyle.Danger);

    const moveBtn = new ButtonBuilder()
      .setLabel('🔊 음성채널 이동')
      .setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${interaction.guild.id}/${voice.id}`);

    const row = new ActionRowBuilder().addComponents(
      joinBtn,
      leaveBtn,
      moveBtn
    );

    const msg = await interaction.reply({
      content: buildMessage(team),
      components: [row],
      fetchReply: true
    });

    teams.set(msg.id, team);
  }

  /* 2️⃣ 참가하기 */
  if (interaction.isButton() && interaction.customId === 'join') {
    const team = teams.get(interaction.message.id);
    if (!team) return;

    if (team.members.includes(interaction.user.id)) {
      return interaction.reply({
        content: '이미 참가한 팀입니다!',
        ephemeral: true
      });
    }

    if (team.members.length >= team.max) {
      return interaction.reply({
        content: '❌ 모집이 마감되었습니다!',
        ephemeral: true
      });
    }

    team.members.push(interaction.user.id);

    await interaction.update({
      content: buildMessage(team)
    });
  }

  /* 3️⃣ 나가기 */
  if (interaction.isButton() && interaction.customId === 'leave') {
    const team = teams.get(interaction.message.id);
    if (!team) return;

    if (!team.members.includes(interaction.user.id)) {
      return interaction.reply({
        content: '팀에 참가하지 않았습니다!',
        ephemeral: true
      });
    }

    // 팀원 제거
    team.members = team.members.filter(id => id !== interaction.user.id);

    // 팀장이 나갔을 경우
    if (interaction.user.id === team.leaderId) {
      if (team.members.length > 0) {
        team.leaderId = team.members[0];
      }
    }

    // 팀이 비면 자동 삭제
    if (team.members.length === 0) {
      teams.delete(interaction.message.id);
      return interaction.update({
        content: '❌ 팀 모집이 종료되었습니다.',
        components: []
      });
    }

    await interaction.update({
      content: buildMessage(team)
    });
  }
});

/* ===============================
   메시지 생성
================================ */
function buildMessage(team) {
  const list = team.members.map(id => `<@${id}>`).join('\n');

  return (
    `🎮 **TEAM FINDER**\n\n` +
    `게임: **${team.game}**\n` +
    `모드: **${team.mode}**\n` +
    `인원: **${team.members.length} / ${team.max}**\n\n` +
    `👑 팀장: <@${team.leaderId}>\n\n` +
    `👥 참가자:\n${list}`
  );
}

/* ===============================
   로그인
================================ */
client.login(process.env.DISCORD_TOKEN);
