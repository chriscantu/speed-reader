import XCTest

/// Paper color tests, including the migration from the old theme setting.
extension SettingsTests {
    // MARK: - Paper

    func testReaderPaperRawValues() {
        XCTAssertEqual(ReaderPaper.white.rawValue, "white")
        XCTAssertEqual(ReaderPaper.cream.rawValue, "cream")
        XCTAssertEqual(ReaderPaper.slate.rawValue, "slate")
        XCTAssertEqual(ReaderPaper.black.rawValue, "black")
    }

    func testReaderPaperAllCasesCount() {
        XCTAssertEqual(ReaderPaper.allCases.count, 4)
    }

    func testReaderPaperDisplayNames() {
        XCTAssertEqual(ReaderPaper.white.displayName, "White")
        XCTAssertEqual(ReaderPaper.cream.displayName, "Cream")
        XCTAssertEqual(ReaderPaper.slate.displayName, "Slate")
        XCTAssertEqual(ReaderPaper.black.displayName, "Black")
    }

    func testPaperDefaultIsCream() {
        XCTAssertEqual(SettingsKeys.Defaults.paper, .cream)
    }

    func testPaperKeyIsNamespaced() {
        XCTAssertEqual(SettingsKeys.paper, "sr_paper")
        XCTAssertEqual(SettingsKeys.migratedToPaper, "sr_migratedToPaper")
    }

    func testSaveSettingsAcceptsAllValidPaperValues() {
        let store = makeDefaults()
        for rawValue in ["white", "cream", "slate", "black"] {
            let count = SettingsKeys.saveSettings(["paper": rawValue], to: store)
            XCTAssertEqual(count, 1, "Expected '\(rawValue)' to be accepted")
            XCTAssertEqual(store.string(forKey: SettingsKeys.paper), rawValue)
        }
    }

    func testSaveSettingsRejectsInvalidPaperRawValue() {
        let store = makeDefaults()
        let count = SettingsKeys.saveSettings(["paper": "magenta"], to: store)
        XCTAssertEqual(count, 0)
    }

    func testSaveSettingsRejectsPaperWithWrongType() {
        let store = makeDefaults()
        let count = SettingsKeys.saveSettings(["paper": 42], to: store)
        XCTAssertEqual(count, 0)
    }

    // MARK: - Migration from theme to paper

    func testMigrationMapsLightToWhite() {
        let store = makeDefaults()
        store.set("light", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertEqual(store.string(forKey: SettingsKeys.paper), "white")
    }

    func testMigrationMapsDarkToSlate() {
        let store = makeDefaults()
        store.set("dark", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertEqual(store.string(forKey: SettingsKeys.paper), "slate")
    }

    func testMigrationMapsSystemToCream() {
        let store = makeDefaults()
        store.set("system", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertEqual(store.string(forKey: SettingsKeys.paper), "cream")
    }

    func testMigrationMapsMissingThemeToCream() {
        let store = makeDefaults()
        // No sr_theme key set
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertEqual(store.string(forKey: SettingsKeys.paper), "cream")
    }

    func testMigrationMapsUnknownThemeToCream() {
        let store = makeDefaults()
        store.set("neon-pink", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertEqual(store.string(forKey: SettingsKeys.paper), "cream")
    }

    func testMigrationSetsMigratedFlag() {
        let store = makeDefaults()
        store.set("light", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertTrue(store.bool(forKey: SettingsKeys.migratedToPaper))
    }

    func testMigrationDeletesOldThemeKey() {
        let store = makeDefaults()
        store.set("dark", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertNil(store.object(forKey: "sr_theme"))
    }

    func testMigrationIsIdempotent() {
        let store = makeDefaults()
        store.set("dark", forKey: "sr_theme")
        SettingsKeys.migrateThemeToPaper(in: store)
        // Second run: user has since changed paper to "white" explicitly
        store.set("white", forKey: SettingsKeys.paper)
        SettingsKeys.migrateThemeToPaper(in: store)
        // Expect user's explicit choice preserved, not reset to "slate"
        XCTAssertEqual(store.string(forKey: SettingsKeys.paper), "white")
        XCTAssertNil(store.object(forKey: "sr_theme"),
                     "sr_theme should remain absent after the no-op second migration")
    }

    func testMigrationSkipsIfAlreadyMigrated() {
        let store = makeDefaults()
        store.set(true, forKey: SettingsKeys.migratedToPaper)
        store.set("dark", forKey: "sr_theme")  // Should be ignored
        SettingsKeys.migrateThemeToPaper(in: store)
        XCTAssertNil(store.string(forKey: SettingsKeys.paper))
        XCTAssertEqual(store.string(forKey: "sr_theme"), "dark",
                       "sr_theme should be untouched when migration early-returns")
    }

    func testDefaultPaperIsCream() {
        let settings = makeSettings()
        XCTAssertEqual(settings.paper, .cream)
    }

    func testSetPaperPersists() {
        let store = makeDefaults()
        let first = ReaderSettings(defaults: store)
        first.setPaper(.slate)
        let second = ReaderSettings(defaults: store)
        XCTAssertEqual(second.paper, .slate)
    }

    func testInitFallsBackForInvalidPaperRawValue() {
        let store = makeDefaults()
        store.set(true, forKey: SettingsKeys.migratedToPaper)  // skip migration
        store.set("magenta", forKey: SettingsKeys.paper)
        let settings = ReaderSettings(defaults: store)
        XCTAssertEqual(settings.paper, SettingsKeys.Defaults.paper)
    }

    func testInitRunsMigrationFromLegacyTheme() {
        let store = makeDefaults()
        store.set("dark", forKey: "sr_theme")
        // No sr_migratedToPaper flag — migration should run
        let settings = ReaderSettings(defaults: store)
        XCTAssertEqual(settings.paper, .slate)
        XCTAssertNil(store.object(forKey: "sr_theme"))
    }

    func testInitSkipsMigrationWhenAlreadyMigrated() {
        let store = makeDefaults()
        store.set(true, forKey: SettingsKeys.migratedToPaper)
        store.set("white", forKey: SettingsKeys.paper)
        store.set("dark", forKey: "sr_theme")  // Should be ignored
        let settings = ReaderSettings(defaults: store)
        XCTAssertEqual(settings.paper, .white)
    }
}
