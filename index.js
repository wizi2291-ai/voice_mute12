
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
// ПРОВЕРКА ENV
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
// СОХРАНЯЕМ СООБЩЕНИЯ ПАНЕЛИ
// =====================================================

// Здесь хранятся сообщения панели.
// После перезапуска бот дополнительно найдёт их в Discord.
let panelMessages = [];


// =====================================================
// ЗАЩИТА ОТ ОДНОВРЕМЕННОГО ОБНОВЛЕНИЯ
// =====================================================

let panelUpdating = false;
let panelUpdateAgain = false;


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

    const guild =
        await client.guilds.fetch(
            GUILD_ID
        );

    if (!guild) {
        throw new Error('Сервер не найден');
    }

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

    const guild =
        await client.guilds.fetch(
            GUILD_ID
        );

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
        channel.type !== ChannelType.GuildText
    ) {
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
// ПРОВЕРКА: МОЖЕТ ЛИ БОТ МУТИТЬ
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

    // Нельзя модерировать самого бота
    if (
        targetMember.id ===
        botMember.id
    ) {
        return false;
    }

    // Нельзя модерировать владельца сервера
    if (
        targetMember.guild.ownerId ===
        targetMember.id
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
    pageMembers,
    totalMembers,
    currentPage,
    totalPages
) {

    let description = '';

    if (
        totalMembers === 0
    ) {

        description =
            'В голосовом канале сейчас никого нет.';

    } else {

        description =
            `**Канал:** ${voiceChannel.name}\n` +
            `**Участников:** ${totalMembers}\n` +
            `**Страница:** ${currentPage}/${totalPages}\n\n`;

        for (
            const member
            of pageMembers
        ) {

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
        .setTitle(
            '🎙️ Управление голосовым каналом'
        )
        .setDescription(
            description
        )
        .setFooter({
            text:
                'Нажимайте кнопки ниже для управления микрофонами',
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
            );

    rows.push(
        controlRow
    );


    // -------------------------------------------------
    // КНОПКИ УЧАСТНИКОВ
    // -------------------------------------------------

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
// ПОИСК СУЩЕСТВУЮЩИХ ПАНЕЛЕЙ
// =====================================================

async function getExistingPanelMessages(
    channel
) {

    try {

        // -------------------------------------------------
        // Если уже нашли сообщения ранее
        // -------------------------------------------------

        if (
            panelMessages.length > 0
        ) {

            const result = [];


            for (
                const message
                of panelMessages
            ) {

                try {

                    const freshMessage =
                        await channel.messages.fetch(
                            message.id
                        );


                    if (
                        freshMessage &&
                        freshMessage.author.id ===
                            client.user.id
                    ) {

                        result.push(
                            freshMessage
                        );
                    }

                } catch (error) {

                    // Сообщение удалено
                }
            }


            panelMessages =
                result;


            return result;
        }


        // -------------------------------------------------
        // После перезапуска бота
        // ищем старые панели
        // -------------------------------------------------

        const messages =
            await channel.messages.fetch({
                limit: 100,
            });


        const botMessages =
            messages.filter(
                message =>
                    message.author.id ===
                        client.user.id &&
                    message.embeds.length > 0 &&
                    message.embeds[0].title ===
                        '🎙️ Управление голосовым каналом'
            );


        panelMessages =
            [...botMessages.values()]
                .sort(
                    (a, b) =>
                        a.createdTimestamp -
                        b.createdTimestamp
                );


        console.log(
            `🔎 Найдено панелей: ${panelMessages.length}`
        );


        return panelMessages;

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

    // Если обновление уже выполняется
    if (panelUpdating) {

        panelUpdateAgain = true;

        return;
    }


    panelUpdating = true;


    try {

        const voiceChannel =
            await getVoiceChannel();


        const panelChannel =
            await getPanelChannel();


        // -------------------------------------------------
        // ПОЛУЧАЕМ УЧАСТНИКОВ
        // -------------------------------------------------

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


        // -------------------------------------------------
        // ПОЛУЧАЕМ СТАРЫЕ СООБЩЕНИЯ
        // -------------------------------------------------

        let existingMessages =
            await getExistingPanelMessages(
                panelChannel
            );


        // -------------------------------------------------
        // ЕСЛИ НИКОГО НЕТ
        // -------------------------------------------------

        if (
            members.length === 0
        ) {

            const embed =
                createPanelEmbed(
                    voiceChannel,
                    [],
                    0,
                    1,
                    1
                );


            const components =
                createButtons(
                    [],
                    0
                );


            // Если панель существует —
            // редактируем
            if (
                existingMessages.length > 0
            ) {

                const message =
                    existingMessages[0];


                await message.edit({
                    embeds: [embed],
                    components: components,
                });


                // Удаляем только лишние панели
                for (
                    let i = 1;
                    i < existingMessages.length;
                    i++
                ) {

                    try {

                        await existingMessages[i].delete();

                    } catch (error) {
                        // Игнорируем
                    }
                }


                panelMessages = [
                    message,
                ];


                console.log(
                    '✏️ Панель отредактирована: участников нет'
                );


            } else {

                // Если панели ещё нет —
                // создаём один раз
                const message =
                    await panelChannel.send({
                        embeds: [embed],
                        components: components,
                    });


                panelMessages = [
                    message,
                ];


                console.log(
                    '➕ Панель создана: участников нет'
                );
            }


            return;
        }


        // -------------------------------------------------
        // КОЛИЧЕСТВО СТРАНИЦ
        // -------------------------------------------------

        const totalPages =
            Math.ceil(
                members.length / 20
            );


        // -------------------------------------------------
        // ОБНОВЛЯЕМ СТРАНИЦЫ
        // -------------------------------------------------

        const updatedMessages = [];


        for (
            let page = 0;
            page < totalPages;
            page++
        ) {

            const pageMembers =
                members.slice(
                    page * 20,
                    page * 20 + 20
                );


            const embed =
                createPanelEmbed(
                    voiceChannel,
                    pageMembers,
                    members.length,
                    page + 1,
                    totalPages
                );


            const components =
                createButtons(
                    members,
                    page
                );


            let message =
                existingMessages[page];


            // -------------------------------------------------
            // СУЩЕСТВУЮЩЕЕ СООБЩЕНИЕ
            // -------------------------------------------------

            if (message) {

                try {

                    await message.edit({
                        embeds: [embed],
                        components: components,
                    });


                    console.log(
                        `✏️ Страница ${page + 1}/${totalPages} отредактирована`
                    );

                } catch (error) {

                    console.error(
                        `❌ Не удалось отредактировать страницу ${page + 1}:`,
                        error
                    );


                    // Если сообщение исчезло —
                    // создаём новое
                    message =
                        await panelChannel.send({
                            embeds: [embed],
                            components: components,
                        });


                    console.log(
                        `➕ Страница ${page + 1} создана заново`
                    );
                }

            }

            // -------------------------------------------------
            // НОВОЕ СООБЩЕНИЕ
            // -------------------------------------------------

            else {

                message =
                    await panelChannel.send({
                        embeds: [embed],
                        components: components,
                    });


                console.log(
                    `➕ Создана новая страница ${page + 1}/${totalPages}`
                );
            }


            updatedMessages.push(
                message
            );
        }


        // -------------------------------------------------
        // УДАЛЯЕМ ЛИШНИЕ СТРАНИЦЫ
        // -------------------------------------------------

        if (
            existingMessages.length >
            totalPages
        ) {

            for (
                let i = totalPages;
                i < existingMessages.length;
                i++
            ) {

                try {

                    await existingMessages[i].delete();


                    console.log(
                        `🗑️ Удалена лишняя страница ${i + 1}`
                    );

                } catch (error) {

                    console.error(
                        'Ошибка удаления лишней страницы:',
                        error
                    );
                }
            }
        }


        // -------------------------------------------------
        // СОХРАНЯЕМ АКТУАЛЬНЫЕ СООБЩЕНИЯ
        // -------------------------------------------------

        panelMessages =
            updatedMessages;


        console.log(
            '✅ Панель обновлена через EDIT'
        );

    } catch (error) {

        console.error(
            '❌ Ошибка обновления панели:',
            error
        );

    } finally {

        panelUpdating = false;


        // Если во время обновления
        // пришло ещё одно событие
        if (panelUpdateAgain) {

            panelUpdateAgain = false;

            setTimeout(
                () => {
                    updatePanel();
                },
                100
            );
        }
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


        if (
            !interaction.replied
        ) {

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

            // =============================================
            // SLASH COMMAND
            // =============================================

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


            // =============================================
            // КНОПКИ
            // =============================================

            if (
                !interaction.isButton()
            ) {
                return;
            }


            // =============================================
            // ПРОВЕРКА ПРАВ
            // =============================================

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


            // =============================================
            // МУТ ВСЕХ
            // =============================================

            if (
                interaction.customId ===
                'voice_mute_all'
            ) {

                await muteAll(
                    interaction
                );

                return;
            }


            // =============================================
            // РАЗМУТИТЬ ВСЕХ
            // =============================================

            if (
                interaction.customId ===
                'voice_unmute_all'
            ) {

                await unmuteAll(
                    interaction
                );

                return;
            }


            // =============================================
            // ОБНОВИТЬ
            // =============================================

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


            // =============================================
            // КНОПКА ПОЛЬЗОВАТЕЛЯ
            // =============================================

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
    async (
        oldState,
        newState
    ) => {

        const oldChannelId =
            oldState.channelId;

        const newChannelId =
            newState.channelId;


        // Нас интересует только нужный голосовой канал
        if (
            oldChannelId !==
                VOICE_CHANNEL_ID &&
            newChannelId !==
                VOICE_CHANNEL_ID
        ) {

            return;
        }


        // -------------------------------------------------
        // ЗАДЕРЖКА
        // -------------------------------------------------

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


        // Загружаем / создаём панель
        await updatePanel();
    }
);


// =====================================================
// ОШИБКИ DISCORD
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
