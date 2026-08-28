require('dotenv').config();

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


// =====================================================
// НАСТРОЙКИ
// =====================================================

const TOKEN = process.env.TOKEN;

const GUILD_ID = process.env.GUILD_ID;
const VOICE_CHANNEL_ID = process.env.VOICE_CHANNEL_ID;
const PANEL_CHANNEL_ID = process.env.PANEL_CHANNEL_ID;
const MOD_ROLE_ID = process.env.MOD_ROLE_ID;


// =====================================================
// ПРОВЕРКА .ENV
// =====================================================

if (!TOKEN) {
    console.error('❌ Не указан TOKEN в .env');
    process.exit(1);
}

if (!GUILD_ID) {
    console.error('❌ Не указан GUILD_ID в .env');
    process.exit(1);
}

if (!VOICE_CHANNEL_ID) {
    console.error('❌ Не указан VOICE_CHANNEL_ID в .env');
    process.exit(1);
}

if (!PANEL_CHANNEL_ID) {
    console.error('❌ Не указан PANEL_CHANNEL_ID в .env');
    process.exit(1);
}

if (!MOD_ROLE_ID) {
    console.error('❌ Не указан MOD_ROLE_ID в .env');
    process.exit(1);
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
// СОХРАНЯЕМ ID СООБЩЕНИЙ ПАНЕЛИ
// =====================================================

let panelMessageIds = [];


// =====================================================
// SLASH COMMAND
// =====================================================

const commands = [
    {
        name: 'voicepanel',
        description: 'Обновить панель управления голосовым каналом',
    },
];


// =====================================================
// РЕГИСТРАЦИЯ SLASH COMMAND
// =====================================================

async function registerCommands() {

    const rest = new REST({
        version: '10',
    }).setToken(TOKEN);

    try {

        console.log('⏳ Регистрация slash-команд...');

        await rest.put(
            Routes.applicationGuildCommands(
                client.user.id,
                GUILD_ID
            ),
            {
                body: commands,
            }
        );

        console.log('✅ Slash-команды зарегистрированы');

    } catch (error) {

        console.error(
            '❌ Ошибка регистрации команд:',
            error
        );

    }
}


// =====================================================
// ПОЛУЧЕНИЕ ГОЛОСОВОГО КАНАЛА
// =====================================================

async function getVoiceChannel() {

    const guild = await client.guilds.fetch(GUILD_ID);

    if (!guild) {
        throw new Error('Сервер не найден');
    }

    const channel = await guild.channels.fetch(
        VOICE_CHANNEL_ID
    );

    if (!channel) {
        throw new Error(
            'Голосовой канал не найден'
        );
    }

    if (
        channel.type !== ChannelType.GuildVoice &&
        channel.type !== ChannelType.GuildStageVoice
    ) {
        throw new Error(
            'VOICE_CHANNEL_ID не является голосовым каналом'
        );
    }

    return channel;
}


// =====================================================
// ПОЛУЧЕНИЕ КАНАЛА ПАНЕЛИ
// =====================================================

async function getPanelChannel() {

    const guild = await client.guilds.fetch(GUILD_ID);

    const channel = await guild.channels.fetch(
        PANEL_CHANNEL_ID
    );

    if (!channel) {
        throw new Error(
            'Текстовый канал панели не найден'
        );
    }

    if (channel.type !== ChannelType.GuildText) {
        throw new Error(
            'PANEL_CHANNEL_ID должен быть обычным текстовым каналом'
        );
    }

    return channel;
}


// =====================================================
// ПРОВЕРКА ПРАВ МОДЕРАТОРА
// =====================================================

function hasModeratorPermission(member) {

    if (!member) {
        return false;
    }

    // Администратор всегда может использовать панель
    if (
        member.permissions.has(
            PermissionsBitField.Flags.Administrator
        )
    ) {
        return true;
    }

    // Проверяем роль
    return member.roles.cache.has(
        MOD_ROLE_ID
    );
}


// =====================================================
// ПРОВЕРКА: МОЖЕТ ЛИ БОТ МУТИТЬ УЧАСТНИКА
// =====================================================

function canBotMute(botMember, targetMember) {

    if (!botMember || !targetMember) {
        return false;
    }

    // Нельзя модерировать самого бота
    if (targetMember.id === botMember.id) {
        return false;
    }

    // Нельзя модерировать владельца сервера
    if (
        targetMember.guild.ownerId === targetMember.id
    ) {
        return false;
    }

    // Проверяем иерархию ролей
    if (
        targetMember.roles.highest.position >=
        botMember.roles.highest.position
    ) {
        return false;
    }

    return true;
}


// =====================================================
// СОЗДАНИЕ EMBED
// =====================================================

function createPanelEmbed(
    voiceChannel,
    members
) {

    let description = '';

    if (members.length === 0) {

        description =
            'В голосовом канале сейчас никого нет.';

    } else {

        description =
            `**Канал:** ${voiceChannel.name}\n` +
            `**Участников:** ${members.length}\n\n`;

        for (const member of members) {

            const muted =
                member.voice.serverMute === true;

            const deafened =
                member.voice.serverDeaf === true;

            let status = '🟢';

            if (muted) {
                status = '🔇';
            }

            if (deafened) {
                status = '🔇🔴';
            }

            description +=
                `${status} ${member} — **${member.displayName}**\n`;
        }
    }

    return new EmbedBuilder()
        .setTitle('🎙️ Управление голосовым каналом')
        .setDescription(description)
        .setFooter({
            text: 'Нажимайте кнопки ниже для управления микрофонами'
        })
        .setTimestamp();
}


// =====================================================
// СОЗДАНИЕ КНОПОК
// =====================================================

function createButtons(
    members,
    page = 0
) {

    const rows = [];

    // -------------------------------------------------
    // ОСНОВНЫЕ КНОПКИ
    // -------------------------------------------------

    const controlRow =
        new ActionRowBuilder()
            .addComponents(

                new ButtonBuilder()
                    .setCustomId('voice_mute_all')
                    .setLabel('Замутить всех')
                    .setEmoji('🔇')
                    .setStyle(ButtonStyle.Danger),

                new ButtonBuilder()
                    .setCustomId('voice_unmute_all')
                    .setLabel('Размутить всех')
                    .setEmoji('🔊')
                    .setStyle(ButtonStyle.Success),

                new ButtonBuilder()
                    .setCustomId('voice_refresh')
                    .setLabel('Обновить')
                    .setEmoji('🔄')
                    .setStyle(ButtonStyle.Primary)
            );

    rows.push(controlRow);


    // -------------------------------------------------
    // КНОПКИ УЧАСТНИКОВ
    // -------------------------------------------------

    const start = page * 20;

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

        for (const member of group) {

            const muted =
                member.voice.serverMute === true;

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

            row.addComponents(button);
        }

        rows.push(row);
    }

    return rows;
}


// =====================================================
// УДАЛЕНИЕ СТАРОЙ ПАНЕЛИ
// =====================================================

async function deleteOldPanels(channel) {

    try {

        if (panelMessageIds.length > 0) {

            for (
                const messageId of panelMessageIds
            ) {

                try {

                    const message =
                        await channel.messages.fetch(
                            messageId
                        );

                    if (message) {
                        await message.delete();
                    }

                } catch (error) {
                    // Сообщение уже удалено
                }
            }
        }

        panelMessageIds = [];

    } catch (error) {

        console.error(
            'Ошибка удаления старых панелей:',
            error
        );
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


        // Получаем участников войса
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


        // Удаляем старые сообщения
        await deleteOldPanels(
            panelChannel
        );


        // -------------------------------------------------
        // ЕСЛИ НИКОГО НЕТ
        // -------------------------------------------------

        if (members.length === 0) {

            const embed =
                createPanelEmbed(
                    voiceChannel,
                    members
                );

            const message =
                await panelChannel.send({
                    embeds: [embed],
                    components: [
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
                                    )
                            )
                    ],
                });

            panelMessageIds.push(
                message.id
            );

            return;
        }


        // -------------------------------------------------
        // РАЗБИВАЕМ УЧАСТНИКОВ ПО 20
        // -------------------------------------------------

        const pages =
            Math.ceil(
                members.length / 20
            );


        for (
            let page = 0;
            page < pages;
            page++
        ) {

            const embed =
                createPanelEmbed(
                    voiceChannel,
                    members.slice(
                        page * 20,
                        page * 20 + 20
                    )
                );


            const components =
                createButtons(
                    members,
                    page
                );


            const message =
                await panelChannel.send({
                    embeds: [embed],
                    components,
                });


            panelMessageIds.push(
                message.id
            );
        }


        console.log(
            '✅ Панель обновлена'
        );

    } catch (error) {

        console.error(
            '❌ Ошибка обновления панели:',
            error
        );
    }
}


// =====================================================
// МУТ ОДНОГО ПОЛЬЗОВАТЕЛЯ
// =====================================================

async function toggleUserMute(
    interaction,
    userId
) {

    const voiceChannel =
        await getVoiceChannel();

    const member =
        voiceChannel.members.get(
            userId
        );


    if (!member) {

        return interaction.reply({
            content:
                '❌ Этот пользователь уже вышел из голосового канала.',
            ephemeral: true,
        });
    }


    const guild =
        interaction.guild;

    const botMember =
        guild.members.me;


    if (
        !canBotMute(
            botMember,
            member
        )
    ) {

        return interaction.reply({
            content:
                '❌ Я не могу изменить состояние этого пользователя. Возможно, его роль выше или равна моей роли.',
            ephemeral: true,
        });
    }


    try {

        const currentlyMuted =
            member.voice.serverMute === true;


        await member.voice.setMute(
            !currentlyMuted,
            `Управление через панель — ${interaction.user.tag}`
        );


        await interaction.reply({
            content:
                currentlyMuted
                    ? `🔊 ${member} размучен.`
                    : `🔇 ${member} замучен.`,
            ephemeral: true,
        });


        await updatePanel();

    } catch (error) {

        console.error(
            'Ошибка mute пользователя:',
            error
        );


        if (!interaction.replied) {

            await interaction.reply({
                content:
                    '❌ Не удалось изменить mute пользователя.',
                ephemeral: true,
            });

        }
    }
}


// =====================================================
// МУТ ВСЕХ
// =====================================================

async function muteAll(
    interaction
) {

    const voiceChannel =
        await getVoiceChannel();

    const guild =
        interaction.guild;

    const botMember =
        guild.members.me;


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

            await member.voice.setMute(
                true,
                `Замутить всех — ${interaction.user.tag}`
            );

            success++;

        } catch (error) {

            failed++;
        }
    }


    await interaction.reply({
        content:
            `🔇 Готово!\n\n` +
            `Замучено: **${success}**\n` +
            `Не удалось: **${failed}**`,
        ephemeral: true,
    });


    await updatePanel();
}


// =====================================================
// РАЗМУТИТЬ ВСЕХ
// =====================================================

async function unmuteAll(
    interaction
) {

    const voiceChannel =
        await getVoiceChannel();

    const guild =
        interaction.guild;

    const botMember =
        guild.members.me;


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

            await member.voice.setMute(
                false,
                `Размутить всех — ${interaction.user.tag}`
            );

            success++;

        } catch (error) {

            failed++;
        }
    }


    await interaction.reply({
        content:
            `🔊 Готово!\n\n` +
            `Размучено: **${success}**\n` +
            `Не удалось: **${failed}**`,
        ephemeral: true,
    });


    await updatePanel();
}


// =====================================================
// INTERACTIONS
// =====================================================

client.on(
    'interactionCreate',
    async interaction => {

        try {

            // ---------------------------------------------
            // SLASH COMMAND
            // ---------------------------------------------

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
                                '❌ У вас нет прав для управления голосовым каналом.',
                            ephemeral: true,
                        });
                    }


                    await interaction.deferReply({
                        ephemeral: true,
                    });


                    await updatePanel();


                    await interaction.editReply({
                        content:
                            '✅ Панель голосового управления обновлена.',
                    });
                }

                return;
            }


            // ---------------------------------------------
            // КНОПКИ
            // ---------------------------------------------

            if (
                !interaction.isButton()
            ) {
                return;
            }


            // Проверяем права
            if (
                !hasModeratorPermission(
                    interaction.member
                )
            ) {

                return interaction.reply({
                    content:
                        '❌ У вас нет прав для использования этой панели.',
                    ephemeral: true,
                });
            }


            // ---------------------------------------------
            // МУТ ВСЕХ
            // ---------------------------------------------

            if (
                interaction.customId ===
                'voice_mute_all'
            ) {

                await muteAll(
                    interaction
                );

                return;
            }


            // ---------------------------------------------
            // РАЗМУТИТЬ ВСЕХ
            // ---------------------------------------------

            if (
                interaction.customId ===
                'voice_unmute_all'
            ) {

                await unmuteAll(
                    interaction
                );

                return;
            }


            // ---------------------------------------------
            // ОБНОВИТЬ
            // ---------------------------------------------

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


            // ---------------------------------------------
            // КНОПКА КОНКРЕТНОГО ПОЛЬЗОВАТЕЛЯ
            // ---------------------------------------------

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
                            '❌ Произошла ошибка при выполнении действия.',
                    });

                } else {

                    await interaction.reply({
                        content:
                            '❌ Произошла ошибка при выполнении действия.',
                        ephemeral: true,
                    });

                }

            } catch (replyError) {

                console.error(
                    'Ошибка ответа пользователю:',
                    replyError
                );
            }
        }
    }
);


// =====================================================
// ОТСЛЕЖИВАНИЕ ГОЛОСОВЫХ СОСТОЯНИЙ
// =====================================================

let updateTimeout = null;


client.on(
    'voiceStateUpdate',
    async (oldState, newState) => {

        // Нас интересует только нужный голосовой канал
        const oldChannelId =
            oldState.channelId;

        const newChannelId =
            newState.channelId;


        if (
            oldChannelId !== VOICE_CHANNEL_ID &&
            newChannelId !== VOICE_CHANNEL_ID
        ) {
            return;
        }


        // Небольшая задержка,
        // чтобы Discord успел обновить состояние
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
    'ready',
    async () => {

        console.log('');
        console.log(
            '======================================'
        );
        console.log(
            `🤖 Бот запущен: ${client.user.tag}`
        );
        console.log(
            `🆔 ID бота: ${client.user.id}`
        );
        console.log(
            `🏠 Сервер: ${GUILD_ID}`
        );
        console.log(
            `🎙️ Voice: ${VOICE_CHANNEL_ID}`
        );
        console.log(
            `💬 Panel: ${PANEL_CHANNEL_ID}`
        );
        console.log(
            `👮 Moderator Role: ${MOD_ROLE_ID}`
        );
        console.log(
            '======================================'
        );
        console.log('');


        // Регистрируем команды
        await registerCommands();


        // Создаём панель
        await updatePanel();
    }
);


// =====================================================
// ОШИБКИ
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