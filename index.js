
require('dotenv').config();

const path = require('path');
const fs = require('fs');
const http = require('http');

const {
    Client,
    GatewayIntentBits,
    Partials,
    PermissionsBitField,
    ChannelType,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    REST,
    Routes,
} = require('discord.js');

const {
    joinVoiceChannel,
    createAudioPlayer,
    createAudioResource,
    AudioPlayerStatus,
    VoiceConnectionStatus,
    NoSubscriberBehavior,
    entersState,
    StreamType,
} = require('@discordjs/voice');


// =====================================================
// НАСТРОЙКИ
// =====================================================

const TOKEN = process.env.TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const VOICE_CHANNEL_ID = process.env.VOICE_CHANNEL_ID;
const PANEL_CHANNEL_ID = process.env.PANEL_CHANNEL_ID;
const MOD_ROLE_ID = process.env.MOD_ROLE_ID;


// =====================================================
// HTTP SERVER ДЛЯ RENDER
// =====================================================

const PORT = Number(process.env.PORT) || 10000;

const server = http.createServer((req, res) => {

    // ---------------------------------------------
    // HEALTH CHECK
    // ---------------------------------------------

    if (req.url === '/health') {

        res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-cache',
        });

        res.end(JSON.stringify({

            status: 'ok',

            bot: client.user
                ? 'online'
                : 'starting',

            botId: client.user
                ? client.user.id
                : null,

            guildId: GUILD_ID,

            uptime: Math.floor(
                process.uptime()
            ),

            timestamp:
                new Date().toISOString(),

        }));

        return;
    }


    // ---------------------------------------------
    // ROOT
    // ---------------------------------------------

    if (req.url === '/') {

        res.writeHead(200, {
            'Content-Type':
                'text/plain; charset=utf-8',
        });

        res.end(
            'Discord bot is running.'
        );

        return;
    }


    // ---------------------------------------------
    // 404
    // ---------------------------------------------

    res.writeHead(404, {
        'Content-Type':
            'text/plain; charset=utf-8',
    });

    res.end('Not found');

});


// =====================================================
// ЗАПУСК HTTP SERVER
// =====================================================

server.listen(
    PORT,
    '0.0.0.0',
    () => {

        console.log(
            `🌐 HTTP server запущен на порту ${PORT}`
        );

        console.log(
            `❤️ Health: /health`
        );

    }
);


// =====================================================
// АУДИОФАЙЛ
// =====================================================

const ROUND_AUDIO_FILE = path.join(
    __dirname,
    'sounds',
    'round-started.mp3'
);


// =====================================================
// ПРОВЕРКА НАСТРОЕК
// =====================================================

if (!TOKEN) {

    console.error(
        '❌ В .env не указан TOKEN'
    );

    process.exit(1);

}

if (!GUILD_ID) {

    console.error(
        '❌ В .env не указан GUILD_ID'
    );

    process.exit(1);

}

if (!VOICE_CHANNEL_ID) {

    console.error(
        '❌ В .env не указан VOICE_CHANNEL_ID'
    );

    process.exit(1);

}

if (!PANEL_CHANNEL_ID) {

    console.error(
        '❌ В .env не указан PANEL_CHANNEL_ID'
    );

    process.exit(1);

}

if (!MOD_ROLE_ID) {

    console.error(
        '❌ В .env не указан MOD_ROLE_ID'
    );

    process.exit(1);

}


// =====================================================
// ПРОВЕРКА MP3
// =====================================================

if (!fs.existsSync(ROUND_AUDIO_FILE)) {

    console.warn('');

    console.warn(
        '⚠️ Не найден аудиофайл:'
    );

    console.warn(
        ROUND_AUDIO_FILE
    );

    console.warn(
        'Создай папку sounds и положи туда round-started.mp3'
    );

    console.warn('');

}


// =====================================================
// DISCORD CLIENT
// =====================================================

const client = new Client({

    intents: [

        GatewayIntentBits.Guilds,

        GatewayIntentBits.GuildVoiceStates,

    ],

    partials: [

        Partials.Channel,

    ],

});


// =====================================================
// ПЕРЕМЕННЫЕ
// =====================================================

let panelMessageId = null;

let extraPanelMessageIds = [];

let updateTimeout = null;

let roundPlayer = null;

let roundConnection = null;

let roundPlaying = false;


// =====================================================
// SLASH COMMANDS
// =====================================================

const commands = [

    {

        name: 'voicepanel',

        description:
            'Создать или обновить панель управления войсом',

    },

];


// =====================================================
// РЕГИСТРАЦИЯ КОМАНД
// =====================================================

async function registerCommands() {

    const rest =
        new REST({
            version: '10',
        }).setToken(TOKEN);


    try {

        console.log(
            '⏳ Регистрация slash-команд...'
        );


        await rest.put(

            Routes.applicationGuildCommands(

                client.user.id,

                GUILD_ID

            ),

            {

                body: commands,

            }

        );


        console.log(
            '✅ Slash-команды зарегистрированы'
        );


    } catch (error) {

        console.error(
            '❌ Ошибка регистрации команд:',
            error
        );

    }

}


// =====================================================
// ПОЛУЧЕНИЕ СЕРВЕРА
// =====================================================

async function getGuild() {

    const guild =
        await client.guilds.fetch(
            GUILD_ID
        );


    if (!guild) {

        throw new Error(
            'Сервер не найден'
        );

    }


    return guild;

}


// =====================================================
// ПОЛУЧЕНИЕ VOICE
// =====================================================

async function getVoiceChannel() {

    const guild =
        await getGuild();


    const channel =
        await guild.channels.fetch(
            VOICE_CHANNEL_ID
        );


    if (!channel) {

        throw new Error(
            'Голосовой канал не найден'
        );

    }


    if (

        channel.type !==
            ChannelType.GuildVoice &&

        channel.type !==
            ChannelType.GuildStageVoice

    ) {

        throw new Error(
            'VOICE_CHANNEL_ID не является голосовым каналом'
        );

    }


    return channel;

}


// =====================================================
// ПОЛУЧЕНИЕ ТЕКСТОВОГО КАНАЛА
// =====================================================

async function getPanelChannel() {

    const guild =
        await getGuild();


    const channel =
        await guild.channels.fetch(
            PANEL_CHANNEL_ID
        );


    if (!channel) {

        throw new Error(
            'Текстовый канал панели не найден'
        );

    }


    if (
        channel.type !==
        ChannelType.GuildText
    ) {

        throw new Error(
            'PANEL_CHANNEL_ID должен быть текстовым каналом'
        );

    }


    return channel;

}


// =====================================================
// ПРОВЕРКА ПРАВ
// =====================================================

function hasModeratorPermission(
    member
) {

    if (!member) {

        return false;

    }


    if (
        member.permissions.has(
            PermissionsBitField.Flags.Administrator
        )
    ) {

        return true;

    }


    return member.roles.cache.has(
        MOD_ROLE_ID
    );

}


// =====================================================
// МОЖЕТ ЛИ БОТ МУТИТЬ
// =====================================================

function canBotMute(
    botMember,
    targetMember
) {

    if (
        !botMember ||
        !targetMember
    ) {

        return false;

    }


    if (
        botMember.id ===
        targetMember.id
    ) {

        return false;

    }


    if (
        targetMember.guild.ownerId ===
        targetMember.id
    ) {

        return false;

    }


    if (
        targetMember.roles.highest.position >=
        botMember.roles.highest.position
    ) {

        return false;

    }


    return true;

}


// =====================================================
// EMBED
// =====================================================

function createPanelEmbed(
    voiceChannel,
    members
) {

    let description = '';


    if (
        members.length === 0
    ) {

        description =
            'В голосовом канале сейчас никого нет.';

    } else {

        description =
            `**Канал:** ${voiceChannel.name}\n` +
            `**Участников:** ${members.length}\n\n`;


        for (
            const member
            of members
        ) {

            const muted =
                member.voice.serverMute;


            const deafened =
                member.voice.serverDeaf;


            let status = '🟢';


            if (muted) {

                status = '🔇';

            } else if (deafened) {

                status = '🔴';

            }


            description +=
                `${status} ${member} — **${member.displayName}**\n`;

        }

    }


    return new EmbedBuilder()

        .setTitle(
            '🎙️ Управление голосовым каналом'
        )

        .setDescription(
            description
        )

        .setFooter({

            text:
                'Управление микрофонами и раундом'

        })

        .setTimestamp();

}


// =====================================================
// КНОПКИ
// =====================================================

function createButtons(
    members,
    page = 0
) {

    const rows = [];


    const controlRow =
        new ActionRowBuilder()

            .addComponents(

                new ButtonBuilder()

                    .setCustomId(
                        'voice_mute_all'
                    )

                    .setLabel(
                        'Замутить всех'
                    )

                    .setEmoji('🔇')

                    .setStyle(
                        ButtonStyle.Danger
                    ),


                new ButtonBuilder()

                    .setCustomId(
                        'voice_unmute_all'
                    )

                    .setLabel(
                        'Размутить всех'
                    )

                    .setEmoji('🔊')

                    .setStyle(
                        ButtonStyle.Success
                    ),


                new ButtonBuilder()

                    .setCustomId(
                        'voice_refresh'
                    )

                    .setLabel(
                        'Обновить'
                    )

                    .setEmoji('🔄')

                    .setStyle(
                        ButtonStyle.Primary
                    ),


                new ButtonBuilder()

                    .setCustomId(
                        'voice_round_started'
                    )

                    .setLabel(
                        'Раунд начался'
                    )

                    .setEmoji('🎙️')

                    .setStyle(
                        ButtonStyle.Primary
                    )

            );


    rows.push(
        controlRow
    );


    const start =
        page * 20;


    const pageMembers =
        members.slice(
            start,
            start + 20
        );


    for (
        let i = 0;
        i < pageMembers.length;
        i += 5
    ) {

        const row =
            new ActionRowBuilder();


        const group =
            pageMembers.slice(
                i,
                i + 5
            );


        for (
            const member
            of group
        ) {

            const muted =
                member.voice.serverMute;


            const button =
                new ButtonBuilder()

                    .setCustomId(
                        `voice_user_${member.id}`
                    )

                    .setLabel(

                        muted

                            ? `🔊 ${member.displayName}`

                            : `🔇 ${member.displayName}`

                    )

                    .setStyle(

                        muted

                            ? ButtonStyle.Success

                            : ButtonStyle.Secondary

                    );


            row.addComponents(
                button
            );

        }


        rows.push(
            row
        );

    }


    return rows;

}


// =====================================================
// ПОИСК ПАНЕЛЕЙ
// =====================================================

async function findExistingPanels(
    channel
) {

    try {

        const messages =
            await channel.messages.fetch({

                limit: 100,

            });


        const panels =
            messages.filter(

                message =>

                    message.author.id ===
                        client.user.id &&

                    message.embeds.length > 0 &&

                    message.embeds[0].title ===
                        '🎙️ Управление голосовым каналом'

            );


        return [
            ...panels.values()
        ]
            .sort(

                (a, b) =>

                    a.createdTimestamp -
                    b.createdTimestamp

            );


    } catch (error) {

        console.error(
            '❌ Ошибка поиска панели:',
            error
        );


        return [];

    }

}


// =====================================================
// ОБНОВЛЕНИЕ ПАНЕЛИ
// =====================================================

async function updatePanel() {

    try {

        const voiceChannel =
            await getVoiceChannel();


        const panelChannel =
            await getPanelChannel();


        const members =
            [...voiceChannel.members.values()]
                .sort(

                    (a, b) =>

                        a.displayName.localeCompare(
                            b.displayName,
                            'ru'
                        )

                );


        console.log(
            `🎙️ Участников в войсе: ${members.length}`
        );


        let panels =
            await findExistingPanels(
                panelChannel
            );


        if (
            panels.length === 0
        ) {

            const embed =
                createPanelEmbed(
                    voiceChannel,
                    members
                );


            const components =
                createButtons(
                    members,
                    0
                );


            const message =
                await panelChannel.send({

                    embeds: [
                        embed
                    ],

                    components,

                });


            panelMessageId =
                message.id;


            extraPanelMessageIds = [];


            console.log(
                '✅ Панель создана'
            );


            return;

        }


        const mainPanel =
            panels[0];


        panelMessageId =
            mainPanel.id;


        const firstPageMembers =
            members.slice(
                0,
                20
            );


        const mainEmbed =
            createPanelEmbed(
                voiceChannel,
                firstPageMembers
            );


        const mainComponents =
            createButtons(
                members,
                0
            );


        await mainPanel.edit({

            embeds: [
                mainEmbed
            ],

            components:
                mainComponents,

        });


        console.log(
            '✏️ Главное сообщение панели изменено'
        );


        const pages =
            Math.ceil(
                members.length / 20
            );


        extraPanelMessageIds = [];


        for (
            let page = 1;
            page < pages;
            page++
        ) {

            const pageMembers =
                members.slice(
                    page * 20,
                    page * 20 + 20
                );


            const pageEmbed =
                createPanelEmbed(
                    voiceChannel,
                    pageMembers
                );


            const pageComponents =
                createButtons(
                    members,
                    page
                );


            if (
                panels[page]
            ) {

                await panels[page].edit({

                    embeds: [
                        pageEmbed
                    ],

                    components:
                        pageComponents,

                });


                extraPanelMessageIds.push(
                    panels[page].id
                );


            } else {

                const newMessage =
                    await panelChannel.send({

                        embeds: [
                            pageEmbed
                        ],

                        components:
                            pageComponents,

                    });


                extraPanelMessageIds.push(
                    newMessage.id
                );

            }

        }


        if (
            panels.length > pages
        ) {

            for (
                let i = pages;
                i < panels.length;
                i++
            ) {

                try {

                    await panels[i].delete();

                } catch (error) {

                    // Игнорируем

                }

            }

        }


    } catch (error) {

        console.error(
            '❌ Ошибка обновления панели:',
            error
        );

    }

}


// =====================================================
// МУТ / РАЗМУТ ОДНОГО
// =====================================================

async function toggleUserMute(
    interaction,
    userId
) {

    try {

        const voiceChannel =
            await getVoiceChannel();


        const member =
            voiceChannel.members.get(
                userId
            );


        if (!member) {

            return interaction.reply({

                content:
                    '❌ Пользователь уже вышел из войса.',

                ephemeral: true,

            });

        }


        const botMember =
            interaction.guild.members.me;


        if (
            !canBotMute(
                botMember,
                member
            )
        ) {

            return interaction.reply({

                content:
                    '❌ Бот не может управлять этим пользователем из-за иерархии ролей.',

                ephemeral: true,

            });

        }


        const isMuted =
            member.voice.serverMute;


        await member.voice.setMute(

            !isMuted,

            isMuted

                ? `Размут через панель — ${interaction.user.tag}`

                : `Мут через панель — ${interaction.user.tag}`

        );


        await interaction.reply({

            content:

                isMuted

                    ? `🔊 ${member.displayName} размучен.`

                    : `🔇 ${member.displayName} замучен.`,

            ephemeral: true,

        });


        await updatePanel();


    } catch (error) {

        console.error(
            '❌ Ошибка mute:',
            error
        );


        try {

            if (
                interaction.deferred ||
                interaction.replied
            ) {

                await interaction.editReply({

                    content:
                        '❌ Не удалось изменить mute.',

                });

            } else {

                await interaction.reply({

                    content:
                        '❌ Не удалось изменить mute.',

                    ephemeral: true,

                });

            }

        } catch (replyError) {

            console.error(
                '❌ Ошибка ответа mute:',
                replyError
            );

        }

    }

}


// =====================================================
// МУТ ВСЕХ
// =====================================================

async function muteAll(
    interaction
) {

    try {

        const voiceChannel =
            await getVoiceChannel();


        const botMember =
            interaction.guild.members.me;


        let success = 0;

        let failed = 0;


        for (
            const member
            of voiceChannel.members.values()
        ) {

            if (
                !canBotMute(
                    botMember,
                    member
                )
            ) {

                failed++;

                continue;

            }


            try {

                if (
                    !member.voice.serverMute
                ) {

                    await member.voice.setMute(

                        true,

                        `Мут всех через панель — ${interaction.user.tag}`

                    );

                    success++;

                }

            } catch (error) {

                failed++;

            }

        }


        await interaction.reply({

            content:
                `🔇 **Мут всех завершён**\n\n` +
                `Замучено: **${success}**\n` +
                `Не удалось: **${failed}**`,

            ephemeral: true,

        });


        await updatePanel();


    } catch (error) {

        console.error(
            '❌ Ошибка mute всех:',
            error
        );


        try {

            if (
                interaction.deferred ||
                interaction.replied
            ) {

                await interaction.editReply({

                    content:
                        '❌ Не удалось выполнить мут всех.',

                });

            } else {

                await interaction.reply({

                    content:
                        '❌ Не удалось выполнить мут всех.',

                    ephemeral: true,

                });

            }

        } catch (replyError) {

            console.error(
                replyError
            );

        }

    }

}


// =====================================================
// РАЗМУТИТЬ ВСЕХ
// =====================================================

async function unmuteAll(
    interaction
) {

    try {

        const voiceChannel =
            await getVoiceChannel();


        const botMember =
            interaction.guild.members.me;


        let success = 0;

        let failed = 0;


        for (
            const member
            of voiceChannel.members.values()
        ) {

            if (
                !canBotMute(
                    botMember,
                    member
                )
            ) {

                failed++;

                continue;

            }


            try {

                if (
                    member.voice.serverMute
                ) {

                    await member.voice.setMute(

                        false,

                        `Размут всех через панель — ${interaction.user.tag}`

                    );

                    success++;

                }

            } catch (error) {

                failed++;

            }

        }


        await interaction.reply({

            content:
                `🔊 **Размут всех завершён**\n\n` +
                `Размучено: **${success}**\n` +
                `Не удалось: **${failed}**`,

            ephemeral: true,

        });


        await updatePanel();


    } catch (error) {

        console.error(
            '❌ Ошибка размут всех:',
            error
        );


        try {

            if (
                interaction.deferred ||
                interaction.replied
            ) {

                await interaction.editReply({

                    content:
                        '❌ Не удалось выполнить размут всех.',

                });

            } else {

                await interaction.reply({

                    content:
                        '❌ Не удалось выполнить размут всех.',

                    ephemeral: true,

                });

            }

        } catch (replyError) {

            console.error(
                replyError
            );

        }

    }

}


// =====================================================
// 🎙️ РАУНД НАЧАЛСЯ
// =====================================================

async function playRoundStarted(
    interaction
) {

    // =================================================
    // СРАЗУ ПОДТВЕРЖДАЕМ INTERACTION
    // =================================================

    try {

        await interaction.deferReply({

            ephemeral: true,

        });

    } catch (error) {

        console.error(
            '❌ Не удалось подтвердить interaction:',
            error
        );

        return;

    }


    // =================================================
    // ПРОВЕРКА MP3
    // =================================================

    if (
        !fs.existsSync(
            ROUND_AUDIO_FILE
        )
    ) {

        try {

            await interaction.editReply({

                content:
                    '❌ Не найден `sounds/round-started.mp3`.',

            });

        } catch (error) {

            console.error(
                error
            );

        }

        return;

    }


    // =================================================
    // ПРОВЕРКА: УЖЕ ИГРАЕТ
    // =================================================

    if (
        roundPlaying
    ) {

        try {

            await interaction.editReply({

                content:
                    '⏳ Объявление уже проигрывается.',

            });

        } catch (error) {

            console.error(
                error
            );

        }

        return;

    }


    roundPlaying = true;


    try {

        const voiceChannel =
            await getVoiceChannel();


        const botMember =
            interaction.guild.members.me;


        if (!botMember) {

            throw new Error(
                'Не удалось получить объект бота.'
            );

        }


        const permissions =
            voiceChannel.permissionsFor(
                botMember
            );


        if (
            !permissions ||
            !permissions.has(
                PermissionsBitField.Flags.Connect
            )
        ) {

            throw new Error(
                'У бота нет права Connect.'
            );

        }


        if (
            !permissions.has(
                PermissionsBitField.Flags.Speak
            )
        ) {

            throw new Error(
                'У бота нет права Speak.'
            );

        }


        await interaction.editReply({

            content:
                '🎙️ Бот заходит в войс и объявляет: **«Раунд начался!»**',

        });


        roundConnection =
            joinVoiceChannel({

                channelId:
                    voiceChannel.id,

                guildId:
                    voiceChannel.guild.id,

                adapterCreator:
                    voiceChannel.guild.voiceAdapterCreator,

                selfDeaf: false,

                selfMute: false,

            });


        await entersState(

            roundConnection,

            VoiceConnectionStatus.Ready,

            15_000

        );


        console.log(
            '🎙️ Бот подключился к войсу'
        );


        roundPlayer =
            createAudioPlayer({

                behaviors: {

                    noSubscriber:
                        NoSubscriberBehavior.Stop,

                },

            });


        roundConnection.subscribe(
            roundPlayer
        );


        const resource =
            createAudioResource(

                ROUND_AUDIO_FILE,

                {

                    inputType:
                        StreamType.Arbitrary,

                    inlineVolume:
                        true,

                }

            );


        if (
            resource.volume
        ) {

            resource.volume.setVolume(
                1.0
            );

        }


        roundPlayer.once(

            AudioPlayerStatus.Playing,

            () => {

                console.log(
                    '🔊 Раунд начался! MP3 воспроизводится.'
                );

            }

        );


        roundPlayer.once(

            AudioPlayerStatus.Idle,

            async () => {

                console.log(
                    '✅ Объявление закончено'
                );


                try {

                    if (
                        interaction.deferred ||
                        interaction.replied
                    ) {

                        await interaction.editReply({

                            content:
                                '✅ **«Раунд начался!»** — объявление воспроизведено.',

                        });

                    }

                } catch (error) {

                    console.error(
                        '❌ Не удалось обновить сообщение:',
                        error
                    );

                }


                disconnectRoundVoice();

            }

        );


        roundPlayer.once(

            'error',

            async error => {

                console.error(
                    '❌ Ошибка AudioPlayer:',
                    error
                );


                try {

                    if (
                        interaction.deferred ||
                        interaction.replied
                    ) {

                        await interaction.editReply({

                            content:
                                `❌ Ошибка воспроизведения аудио.\n\n` +
                                `Причина: ${error.message}`,

                        });

                    }

                } catch (editError) {

                    console.error(
                        '❌ Не удалось изменить сообщение:',
                        editError
                    );

                }


                disconnectRoundVoice();

            }

        );


        console.log(
            '▶️ Запускаем воспроизведение MP3...'
        );


        roundPlayer.play(
            resource
        );


    } catch (error) {

        console.error(
            '❌ Ошибка объявления:',
            error
        );


        disconnectRoundVoice();


        try {

            if (
                interaction.deferred ||
                interaction.replied
            ) {

                await interaction.editReply({

                    content:
                        `❌ Не удалось воспроизвести объявление.\n\n` +
                        `Причина: ${error.message}`,

                });

            }

        } catch (editError) {

            console.error(
                '❌ Не удалось отправить ошибку:',
                editError
            );

        }

    }

}


// =====================================================
// ОТКЛЮЧЕНИЕ ОТ ВОЙСА
// =====================================================

function disconnectRoundVoice() {

    try {

        if (
            roundPlayer
        ) {

            roundPlayer.stop();

        }

    } catch (error) {
        // ignore
    }


    try {

        if (
            roundConnection
        ) {

            roundConnection.destroy();

        }

    } catch (error) {
        // ignore
    }


    roundPlayer = null;

    roundConnection = null;

    roundPlaying = false;


    console.log(
        '👋 Бот вышел из голосового канала'
    );

}


// =====================================================
// INTERACTION CREATE
// =====================================================

client.on(

    'interactionCreate',

    async interaction => {

        try {

            // =================================================
            // SLASH COMMAND
            // =================================================

            if (
                interaction.isChatInputCommand()
            ) {

                if (
                    interaction.commandName ===
                    'voicepanel'
                ) {

                    if (
                        !hasModeratorPermission(
                            interaction.member
                        )
                    ) {

                        return interaction.reply({

                            content:
                                '❌ У вас нет прав для управления панелью.',

                            ephemeral: true,

                        });

                    }


                    await interaction.deferReply({

                        ephemeral: true,

                    });


                    await updatePanel();


                    await interaction.editReply({

                        content:
                            '✅ Панель обновлена.',

                    });

                }


                return;

            }


            // =================================================
            // КНОПКИ
            // =================================================

            if (
                !interaction.isButton()
            ) {

                return;

            }


            // =================================================
            // ПРОВЕРКА ПРАВ
            // =================================================

            if (
                !hasModeratorPermission(
                    interaction.member
                )
            ) {

                return interaction.reply({

                    content:
                        '❌ У вас нет прав для использования панели.',

                    ephemeral: true,

                });

            }


            // =================================================
            // РАУНД
            // =================================================

            if (
                interaction.customId ===
                'voice_round_started'
            ) {

                await playRoundStarted(
                    interaction
                );

                return;

            }


            // =================================================
            // МУТ ВСЕХ
            // =================================================

            if (
                interaction.customId ===
                'voice_mute_all'
            ) {

                await muteAll(
                    interaction
                );

                return;

            }


            // =================================================
            // РАЗМУТ ВСЕХ
            // =================================================

            if (
                interaction.customId ===
                'voice_unmute_all'
            ) {

                await unmuteAll(
                    interaction
                );

                return;

            }


            // =================================================
            // ОБНОВИТЬ
            // =================================================

            if (
                interaction.customId ===
                'voice_refresh'
            ) {

                await interaction.deferReply({

                    ephemeral: true,

                });


                await updatePanel();


                await interaction.editReply({

                    content:
                        '🔄 Панель обновлена.',

                });


                return;

            }


            // =================================================
            // ПОЛЬЗОВАТЕЛЬ
            // =================================================

            if (
                interaction.customId.startsWith(
                    'voice_user_'
                )
            ) {

                const userId =
                    interaction.customId.replace(
                        'voice_user_',
                        ''
                    );


                await toggleUserMute(

                    interaction,

                    userId

                );


                return;

            }

        } catch (error) {

            console.error(
                '❌ Ошибка interaction:',
                error
            );


            try {

                if (
                    interaction.deferred ||
                    interaction.replied
                ) {

                    await interaction.editReply({

                        content:
                            '❌ Произошла ошибка.',

                    });

                } else {

                    await interaction.reply({

                        content:
                            '❌ Произошла ошибка.',

                        ephemeral: true,

                    });

                }

            } catch (replyError) {

                console.error(
                    '❌ Ошибка ответа interaction:',
                    replyError
                );

            }

        }

    }

);


// =====================================================
// VOICE STATE UPDATE
// =====================================================

client.on(

    'voiceStateUpdate',

    async (
        oldState,
        newState
    ) => {

        const oldChannelId =
            oldState.channelId;


        const newChannelId =
            newState.channelId;


        if (

            oldChannelId !==
                VOICE_CHANNEL_ID &&

            newChannelId !==
                VOICE_CHANNEL_ID

        ) {

            return;

        }


        clearTimeout(
            updateTimeout
        );


        updateTimeout =
            setTimeout(

                () => {

                    updatePanel();

                },

                700

            );

    }

);


// =====================================================
// READY
// =====================================================

client.once(

    'clientReady',

    async () => {

        console.log('');

        console.log(
            '========================================'
        );

        console.log(
            `🤖 Бот запущен: ${client.user.tag}`
        );

        console.log(
            `🆔 Bot ID: ${client.user.id}`
        );

        console.log(
            `🏠 Guild ID: ${GUILD_ID}`
        );

        console.log(
            `🎙️ Voice ID: ${VOICE_CHANNEL_ID}`
        );

        console.log(
            `💬 Panel ID: ${PANEL_CHANNEL_ID}`
        );

        console.log(
            `👮 Moderator Role ID: ${MOD_ROLE_ID}`
        );

        console.log(
            `🔊 Audio: ${ROUND_AUDIO_FILE}`
        );

        console.log(
            `🌐 HTTP Port: ${PORT}`
        );

        console.log(
            '========================================'
        );

        console.log('');


        await registerCommands();


        await updatePanel();

    }

);


// =====================================================
// CLIENT ERROR
// =====================================================

client.on(

    'error',

    error => {

        console.error(
            'Discord Client Error:',
            error
        );

    }

);


// =====================================================
// LOGIN
// =====================================================

client.login(
    TOKEN
);
