import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Check,
  Database,
  GraduationCap,
  Keyboard,
  Palette,
  RotateCcw,
  Settings,
} from "lucide-react";
import {
  api,
  errorText,
  passwordChangeEnabled,
  passwordRecoveryEnabled,
} from "../api";
import { useAuth } from "../auth";
import { useLibrary } from "../library/context";
import { useLibraryPreferences } from "../library/preferences-context";
import { ImportFolder } from "../import-folder";
import { RecoveryCodes } from "../recovery-codes";
import { PasswordChange } from "../password-change";
import type { Folder, Material, MaterialPage } from "../types";
import { ErrorBox, Modal, Spinner } from "../ui";
import {
  defaults,
  defaultAccents,
  resolveColors,
  resolvePalette,
  selectMode,
  type Preferences,
} from "./appearance";
import { useAppearance, useSystemDark } from "./provider";
import { ThemePicker } from "./ThemePicker";
import { ThemeChoices, ThemePersonalization } from "./ThemeControls";
import { SoftWindText } from "./SoftWindText";
import { Segmented } from "./Segmented";
import { Select } from "./Select";
import { SearchField } from "./SearchField";
import { TiltPreview } from "./TiltPreview";
import {
  FolderAppearance as AppearanceControls,
  FolderGlyph,
  folderAppearanceStyle,
} from "./FolderAppearance";
import {
  defaultFolderAppearance,
  normalizeFolderAppearance,
  type FolderAppearance,
} from "./folder-appearance";
import { AppearanceStandards } from "./AppearanceStandards";
import { FolderCardPreview } from "./folder-card-preview";
import { MaterialContent } from "./material-content";

const settingsNav = [
  ["Общие", Settings],
  ["Внешний вид", Palette],
  ["Обучение", GraduationCap],
  ["Горячие клавиши", Keyboard],
  ["Данные", Database],
] as const;
export function AppearancePage() {
  const { preferences: p, update, storageFailed } = useAppearance();
  const { data, reload, notify, launch } = useLibrary();
  const {
    user,
    signOut,
    signOutAll,
    passwordUpdateRecommended,
    finishPasswordChange,
  } = useAuth();
  const { search } = useLocation();
  const { preferences: library } = useLibraryPreferences();
  const dark = useSystemDark(),
    active = resolvePalette(p, dark);
  const effectiveAccent = p.accentOverride || defaultAccents[active.id];
  const [tab, setTab] = useState("Внешний вид"),
    [reset, setReset] = useState(false),
    [importing, setImporting] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(search).get("section") === "account")
      setTab("Общие");
  }, [search]);
  const [previewQuery, setPreviewQuery] = useState("Текст в выбранной палитре"),
    [previewTab, setPreviewTab] = useState("Материалы");
  const [folderDraft, setFolderDraft] = useState<FolderAppearance>(() =>
    normalizeFolderAppearance(p.folderDefaults, "question"),
  );
  const [scope, setScope] = useState("global"),
    [preview, setPreview] = useState<{
      folder: Folder;
      material: Material;
    } | null>(null),
    [previewError, setPreviewError] = useState(""),
    [previewLoading, setPreviewLoading] = useState(false),
    [previewRevision, setPreviewRevision] = useState(0);
  const initialFuture = useRef(JSON.stringify(p.folderDefaults));
  const patch = (values: Partial<Preferences>) => update({ ...p, ...values });
  const previewFolder =
    data?.folders.find(
      (folder) =>
        folder.template_key === "interview_questions" && folder.material_count,
    ) || data?.folders.find((folder) => folder.material_count);
  useEffect(() => {
    if (!previewFolder) {
      setPreview(null);
      return;
    }
    const request = new AbortController();
    setPreviewLoading(true);
    setPreviewError("");
    // A library projection never refills a training pool or selects graph questions.
    void api<MaterialPage>(
      `/library/folders/${previewFolder.id}/materials?limit=1&offset=0`,
      { signal: request.signal },
    )
      .then((page) => {
        if (!request.signal.aborted)
          setPreview(
            page.items[0]
              ? { folder: previewFolder, material: page.items[0] }
              : null,
          );
      })
      .catch((e) => {
        if (!request.signal.aborted) setPreviewError(errorText(e));
      })
      .finally(() => {
        if (!request.signal.aborted) setPreviewLoading(false);
      });
    return () => request.abort();
  }, [previewFolder?.id, previewFolder?.updated_at, previewRevision]);
  useEffect(() => {
    const serialized = JSON.stringify(p.folderDefaults);
    if (serialized !== initialFuture.current) {
      initialFuture.current = serialized;
      setFolderDraft(normalizeFolderAppearance(p.folderDefaults, "question"));
    }
  }, [p.folderDefaults]);
  const standard = p.folderStandards[scope] || {
    style: p.folderStyle,
    intensity: p.folderSaturation,
    brightness: p.folderBrightness,
  };
  const future = {
    ...folderDraft,
    standardOverrides: ["style", "intensity", "brightness"],
  };
  return (
    <div className="atlas-library-fidelity atlas-settings-fidelity">
      <header className="page-header">
        <h1>
          <SoftWindText>Настройки</SoftWindText>
        </h1>
      </header>
      {storageFailed && (
        <ErrorBox error="Не удалось сохранить оформление в браузере. Сейчас оно применено только в памяти." />
      )}
      <div className="settings-layout">
        <nav className="settings-nav panel" aria-label="Разделы настроек">
          {settingsNav.map(([name, Icon]) => (
            <button
              type="button"
              key={name}
              className={tab === name ? "active" : ""}
              aria-current={tab === name ? "page" : undefined}
              onClick={() => setTab(name)}
            >
              <Icon size={20} />
              <SoftWindText>{name}</SoftWindText>
            </button>
          ))}
        </nav>
        <section className="panel settings-content">
          <div className="section-title">
            <h2>
              <SoftWindText>{tab}</SoftWindText>
            </h2>
            {tab === "Внешний вид" && <Palette size={24} />}
          </div>
          {tab === "Внешний вид" ? (
            <>
              <p>Оформление интерфейса и базовые настройки отображения.</p>
              <div className="appearance-grid">
                <div>
                  <section className="settings-section">
                    <h3>
                      <SoftWindText>Тема</SoftWindText>
                    </h3>
                    <ThemePicker />
                    <ThemeChoices />
                    <p>Выберите тему интерфейса.</p>
                    <div
                      className="theme-options"
                      role="group"
                      aria-label="Режим темы"
                    >
                      {(
                        [
                          ["dark", "Тёмная"],
                          ["light", "Светлая"],
                          ["system", "Системная"],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          type="button"
                          key={key}
                          aria-pressed={p.appearanceMode === key}
                          className={`theme-option ${key} ${p.appearanceMode === key ? "chosen" : ""}`}
                          onClick={() => update(selectMode(p, key))}
                        >
                          <span className="theme-mini" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                            <b />
                          </span>
                          <span>
                            {p.appearanceMode === key ? "◉" : "○"} {label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                  <section className="settings-section">
                    <div className="section-title">
                      <div>
                        <h3>
                          <SoftWindText>Акцентный цвет</SoftWindText>
                        </h3>
                        <p>Основной цвет элементов и акцентов.</p>
                      </div>
                      <div
                        className="swatches"
                        role="group"
                        aria-label="Акцентный цвет"
                      >
                        {[
                          ["green", "Зелёный"],
                          ["lavender", "Лавандовый"],
                          ["blue", "Голубой"],
                          ["sand", "Песочный"],
                          ["pink", "Пыльно-розовый"],
                        ].map(([key, name]) => {
                          const colors = resolveColors(
                            { ...p, accentOverride: key },
                            dark,
                          );
                          return (
                            <button
                              type="button"
                              key={key}
                              style={{
                                background: colors.accent,
                                color: colors["on-accent"],
                              }}
                              aria-label={name}
                              aria-pressed={effectiveAccent === key}
                              className={`swatch ${key} ${effectiveAccent === key ? "chosen" : ""}`}
                              onClick={() => patch({ accentOverride: key })}
                            >
                              {effectiveAccent === key && <Check size={16} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                  <button
                    className="btn"
                    onClick={() => patch({ accentOverride: null })}
                  >
                    Сбросить акцент к палитре
                  </button>
                  <ThemePersonalization />
                  <section className="settings-section">
                    <h3>
                      <SoftWindText>Плотность интерфейса</SoftWindText>
                    </h3>
                    <Segmented
                      label="Плотность интерфейса"
                      values={["Компактная", "Обычная", "Свободная"]}
                      value={
                        p.density === "compact"
                          ? "Компактная"
                          : p.density === "comfortable"
                            ? "Свободная"
                            : "Обычная"
                      }
                      onChange={(value) =>
                        patch({
                          density:
                            value === "Компактная"
                              ? "compact"
                              : value === "Свободная"
                                ? "comfortable"
                                : "normal",
                        })
                      }
                    />
                  </section>
                  <div className="form-grid settings-section">
                    <label>
                      Иконки папок
                      <Select
                        aria-label="Иконки папок"
                        value={p.folderIcons}
                        onChange={(e) =>
                          patch({
                            folderIcons: e.target
                              .value as Preferences["folderIcons"],
                          })
                        }
                      >
                        <option value="symbols">Символы</option>
                        <option value="outline">Контурные</option>
                      </Select>
                    </label>
                    <label>
                      Цвета папок
                      <Select
                        aria-label="Цвета папок"
                        value={p.folderColors}
                        onChange={(e) =>
                          patch({
                            folderColors: e.target
                              .value as Preferences["folderColors"],
                          })
                        }
                      >
                        <option value="type">По типу</option>
                        <option value="neutral">Нейтральные</option>
                      </Select>
                    </label>
                  </div>
                  <section className="settings-section">
                    <h3>
                      <SoftWindText>Уровень анимаций</SoftWindText>
                    </h3>
                    <Segmented
                      label="Уровень анимаций"
                      values={[
                        "Минимальный",
                        "Сбалансированный",
                        "Выразительный",
                      ]}
                      value={
                        p.motionMode === "minimal"
                          ? "Минимальный"
                          : p.motionMode === "expressive"
                            ? "Выразительный"
                            : "Сбалансированный"
                      }
                      onChange={(value) =>
                        patch({
                          motionMode:
                            value === "Минимальный"
                              ? "minimal"
                              : value === "Выразительный"
                                ? "expressive"
                                : "balanced",
                        })
                      }
                    />
                    <p className="hint">
                      Системное уменьшение движения имеет приоритет над
                      выбранным уровнем.
                    </p>
                  </section>
                  <details className="controls-folder-defaults settings-section">
                    <summary>Оформление будущих папок</summary>
                    <p>
                      Применяется только при создании новых папок. Существующие
                      папки сохраняют свой персональный стиль.
                    </p>
                    <AppearanceControls
                      value={folderDraft}
                      onChange={setFolderDraft}
                    />
                    <div className="inline-actions">
                      <button
                        className="btn primary"
                        onClick={() => {
                          if (patch({ folderDefaults: future }))
                            notify(
                              "Оформление будущих папок сохранено в этом браузере для вашего аккаунта.",
                            );
                        }}
                      >
                        Сохранить оформление будущих папок
                      </button>
                      <button
                        className="btn"
                        onClick={() =>
                          setFolderDraft(
                            normalizeFolderAppearance(
                              p.folderDefaults,
                              "question",
                            ),
                          )
                        }
                      >
                        Отменить правки оформления
                      </button>
                    </div>
                  </details>
                  <details className="settings-section">
                    <summary>Стандарты существующих папок</summary>
                    <div className="form-grid">
                      <label>
                        Форма значка папки
                        <Select
                          aria-label="Форма значка папки"
                          value={p.folderShape}
                          onChange={(e) =>
                            patch({
                              folderShape: e.target
                                .value as Preferences["folderShape"],
                            })
                          }
                        >
                          {[
                            ["rounded", "Скруглённый квадрат"],
                            ["soft", "Мягкий квадрат"],
                            ["circle", "Круг"],
                            ["bare", "Без скругления"],
                          ].map(([key, name]) => (
                            <option key={key} value={key}>
                              {name}
                            </option>
                          ))}
                        </Select>
                      </label>
                      <label>
                        Значок папки по умолчанию
                        <Select
                          aria-label="Значок папки по умолчанию"
                          value={p.folderIcon}
                          onChange={(e) =>
                            patch({ folderIcon: e.target.value })
                          }
                        >
                          {[
                            ["default", "По типу материала"],
                            ["folder", "Папка"],
                            ["book", "Книга"],
                            ["code", "Код"],
                            ["brain", "Знания"],
                            ["language", "Язык"],
                            ["database", "База данных"],
                            ["math", "Формула"],
                            ["graduation", "Обучение"],
                            ["rocket", "Ракета"],
                          ].map(([key, name]) => (
                            <option key={key} value={key}>
                              {name}
                            </option>
                          ))}
                        </Select>
                      </label>
                    </div>
                    <label>
                      Область стандарта
                      <Select
                        aria-label="Область стандарта"
                        value={scope}
                        onChange={(e) => setScope(e.target.value)}
                      >
                        <option value="global">Все папки</option>
                        {library.categories.map((section) => (
                          <option key={section.id} value={section.id}>
                            {section.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label>
                      Стиль папок
                      <Select
                        aria-label="Стиль папок"
                        value={standard.style}
                        onChange={(e) =>
                          patch({
                            folderStandards: {
                              ...p.folderStandards,
                              [scope]: {
                                ...standard,
                                style: e.target
                                  .value as Preferences["folderStyle"],
                              },
                            },
                          })
                        }
                      >
                        {[
                          ["minimal", "Минимальный"],
                          ["tinted", "Тонированный"],
                          ["outline", "Контурный"],
                          ["gradient", "Градиент"],
                          ["onyx", "Оникс"],
                        ].map(([key, name]) => (
                          <option key={key} value={key}>
                            {name}
                          </option>
                        ))}
                      </Select>
                    </label>
                    {(["intensity", "brightness"] as const).map((key) => (
                      <label key={key}>
                        {key === "intensity"
                          ? "Насыщенность стандарта"
                          : "Яркость стандарта"}{" "}
                        · {standard[key]}%
                        <input
                          type="range"
                          min={0}
                          max={200}
                          step={5}
                          aria-label={
                            key === "intensity"
                              ? "Насыщенность стандарта"
                              : "Яркость стандарта"
                          }
                          value={standard[key]}
                          onChange={(e) =>
                            patch({
                              folderStandards: {
                                ...p.folderStandards,
                                [scope]: {
                                  ...standard,
                                  [key]: Number(e.target.value),
                                },
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                    <button
                      className="btn"
                      onClick={() => {
                        const next = { ...p.folderStandards };
                        delete next[scope];
                        patch({ folderStandards: next });
                      }}
                    >
                      Сбросить стандарт
                    </button>
                    <AppearanceStandards
                      appearance={{
                        ...defaultFolderAppearance("question"),
                        ...standard,
                      }}
                      sectionId={scope === "global" ? undefined : scope}
                    />
                  </details>
                  <button className="btn" onClick={() => setReset(true)}>
                    <RotateCcw size={16} />
                    Сбросить внешний вид
                  </button>
                </div>
                <aside
                  className="panel appearance-preview"
                  aria-label="Предпросмотр оформления"
                >
                  <h3>
                    <SoftWindText>Предпросмотр</SoftWindText>
                  </h3>
                  <FolderCardPreview
                    folder={{
                      title: "Backend interview",
                      template_key: "interview_questions",
                      material_count: 0,
                    }}
                    appearance={{ atlasAppearance: future }}
                  />
                  <Segmented
                    label="Вкладки предпросмотра"
                    values={["Материалы", "Избранное"]}
                    value={previewTab}
                    onChange={setPreviewTab}
                  />
                  <div className="preview-selected">
                    {previewTab === "Избранное"
                      ? "Избранный элемент · Favorite state"
                      : "Выбранный элемент · Selected state"}
                  </div>
                  {previewError ? (
                    <ErrorBox
                      error={previewError}
                      retry={() => setPreviewRevision((value) => value + 1)}
                    />
                  ) : previewLoading ? (
                    <Spinner />
                  ) : preview ? (
                    <>
                      <TiltPreview>
                        <MaterialContent
                          folder={preview.folder}
                          material={preview.material}
                          full={false}
                        />
                      </TiltPreview>
                      <div className="rating-row">
                        <button
                          className="btn"
                          onClick={() =>
                            notify(
                              "Предпросмотр: пример состояния «Неправильно»",
                            )
                          }
                        >
                          Неправильно
                        </button>
                        <button
                          className="btn primary"
                          onClick={() =>
                            notify("Предпросмотр: пример состояния «Правильно»")
                          }
                        >
                          Правильно
                        </button>
                      </div>
                    </>
                  ) : (
                    <p>Создайте материал, чтобы увидеть его карточку.</p>
                  )}
                  <div
                    className="settings-folder-previews"
                    aria-label="Примеры будущих папок"
                  >
                    {["Backend interview", "English vocabulary"].map(
                      (title) => (
                        <div className="preview-folder" key={title}>
                          <span
                            className={`folder-symbol shape-${folderDraft.shape}`}
                            style={folderAppearanceStyle(folderDraft, p)}
                          >
                            <FolderGlyph appearance={folderDraft} />
                          </span>
                          <small>{title}</small>
                        </div>
                      ),
                    )}
                  </div>
                  <div className="preview-search">
                    <p>Пример поля поиска</p>
                    <SearchField
                      label="Пример поля"
                      value={previewQuery}
                      onChange={setPreviewQuery}
                      placeholder="Найти материал…"
                    />
                  </div>
                  <p className="hint">
                    Предпросмотр не оценивает ответы и не меняет учебные данные.
                  </p>
                </aside>
              </div>
            </>
          ) : tab === "Общие" ? (
            <>
              <label>
                Имя пользователя
                <input value={user.nickname} readOnly />
              </label>
              <p>
                Часовой пояс: Europe/Moscow. Библиотека и прогресс сохраняются в
                аккаунте.
              </p>
              <div className="inline-actions">
                <button
                  className="btn"
                  aria-label="Sign out"
                  onClick={() =>
                    void signOut().catch((e) => notify(errorText(e)))
                  }
                >
                  Выйти
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    void signOutAll().catch((e) => notify(errorText(e)))
                  }
                >
                  Выйти на всех устройствах
                </button>
                {passwordRecoveryEnabled() && <RecoveryCodes key={user.id} />}
                {passwordChangeEnabled() && (
                  <PasswordChange
                    key={user.id + "-password"}
                    onDone={finishPasswordChange}
                  />
                )}
              </div>
              {passwordUpdateRecommended && (
                <p className="hint">Рекомендуем сменить старый пароль.</p>
              )}
              <p className="hint">
                Сессии входа будут отозваны. Уже выданный доступ на других
                устройствах может действовать до истечения срока.
              </p>
            </>
          ) : tab === "Обучение" ? (
            <>
              <label className="check">
                <input
                  className="atlas-checkbox"
                  type="checkbox"
                  aria-label="Карусель тренировочных карточек"
                  checked={p.trainingCarouselEnabled}
                  onChange={(e) =>
                    patch({ trainingCarouselEnabled: e.target.checked })
                  }
                />
                Карусель тренировочных карточек
              </label>
              <p className="hint">
                Папка может переопределить этот режим. В карусели доступны
                текущая и ранее просмотренные карточки.
              </p>
              <p>
                Параметры алгоритма, пула и пополнения сохраняются в ваших
                планах обучения.
              </p>
              <button
                className="btn primary"
                disabled={!data?.folders.length}
                onClick={() =>
                  launch(data?.folders.map((folder) => folder.id) || [])
                }
              >
                Настроить тренировку
              </button>
              <p className="hint">
                Выберите папки и параметры следующего занятия.
              </p>
            </>
          ) : tab === "Горячие клавиши" ? (
            <>
              <label className="check">
                <input
                  className="atlas-checkbox"
                  type="checkbox"
                  checked={p.hotkeys}
                  onChange={(e) => patch({ hotkeys: e.target.checked })}
                />
                Включить горячие клавиши
              </label>
              <dl className="summary-list">
                <div>
                  <dt>Поиск по папкам</dt>
                  <dd>
                    <kbd>Ctrl / ⌘ K</kbd>
                  </dd>
                </div>
                <div>
                  <dt>Перевернуть карточку в тренировке</dt>
                  <dd>
                    <kbd>Space</kbd>
                  </dd>
                </div>
                <div>
                  <dt>Не помню / Помню в тренировке</dt>
                  <dd>
                    <kbd>1 / 2</kbd>
                  </dd>
                </div>
                <div>
                  <dt>Закрыть меню или диалог</dt>
                  <dd>
                    <kbd>Escape</kbd>
                  </dd>
                </div>
              </dl>
              <p className="hint">
                Навигация Tab и клавиши сфокусированных элементов работают
                независимо от сочетаний.
              </p>
            </>
          ) : (
            <>
              <p>
                Импорт и экспорт папок сохраняют ваши материалы в исходном
                формате. Учебные данные находятся в аккаунте.
              </p>
              <div className="inline-actions">
                <button className="btn" onClick={() => setImporting(true)}>
                  Импортировать папку
                </button>
                <Link className="btn" to="/">
                  Библиотека и экспорт
                </Link>
              </div>
              <p className="hint">
                Локальные черновики и оформление изолированы по аккаунту на этом
                устройстве.
              </p>
            </>
          )}
        </section>
      </div>
      {reset && (
        <Modal
          fidelity
          title="Сбросить внешний вид?"
          onClose={() => setReset(false)}
          footer={
            <>
              <button className="btn" onClick={() => setReset(false)}>
                Отмена
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  update({
                    ...defaults,
                    hotkeys: p.hotkeys,
                    trainingCarouselEnabled: p.trainingCarouselEnabled,
                  });
                  setFolderDraft(defaultFolderAppearance("question"));
                  setReset(false);
                }}
              >
                Подтвердить сброс
              </button>
            </>
          }
        >
          <p>
            Палитра, шрифты и локальные стандарты вернутся к исходным. Учебные
            данные сохранятся.
          </p>
        </Modal>
      )}
      {importing && (
        <ImportFolder
          onClose={() => setImporting(false)}
          onImported={async (result) => {
            await reload();
            notify(`Импортировано ${result.items_created} материалов.`);
          }}
        />
      )}
    </div>
  );
}
