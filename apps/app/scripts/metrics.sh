#!/bin/sh
# Turns the measurements the tests record (reports/measures.json) into the
# model's metrics, for radical check. Run after the tests.
set -e
M=reports/measures.json
# Where a measurement goes: beside the model (locally, for Studio), or, with METRICS_OUT set (CI), into a
# radical-metrics/1 file of its own there, which the verdict reads (radical check --metrics) and CI keeps
# as an artifact, so the git hooks of a clone fetch it with the test reports (radical check --from-ci).
n=0
[ -n "${METRICS_OUT:-}" ] && mkdir -p "$METRICS_OUT"
radsense() {
  n=$((n + 1))
  if [ -n "${METRICS_OUT:-}" ]; then sh ../../radical.sh sense json "$@" --folder ../../.radical/model --out "$METRICS_OUT/$n.json"
  else sh ../../radical.sh sense json "$@" --folder ../../.radical/model; fi
}
# Merge the measures the tests wrote one file each (reports/measures.d/<name>.json).
node -e '
const fs = require("fs"), path = require("path"), dir = "reports/measures.d";
const all = {};
if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) all[path.basename(f, ".json")] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
fs.writeFileSync("reports/measures.json", JSON.stringify(all, null, 2));
'
sense() { radsense "$M" "$@" >/dev/null; }
sense --label fixture=sample-fit \
  --metric ingest.import.duration.max=/importMaxSeconds@s \
  --metric derived.run_file.size.max=/runFileMaxKB@KB
sense --metric recompute.derived.files_differing=/recomputeDerivedFilesDiffering \
  --metric recompute.user.files_changed=/recomputeUserFilesChanged \
  --metric recompute.fit.files_changed=/recomputeFitFilesChanged
sense --label runs=300 --metric recompute.duration=/recomputeSecondsPer300Runs@s
sense --label rule=processing-only-in-worker --metric deps.violations=/processingOnMainThreadViolations
sense --metric deps.undeclared=/depsUndeclared --metric deps.internal_access=/depsInternalAccess --metric deps.cycles=/depsCycles \
  --metric kernel.forbidden_imports=/kernelForbiddenImports --metric kernel.share=/kernelSharePercent@% --metric deps.violations_total=/depsViolations
sense --metric acceptance.recommendations.promenade_segment=/promenadeRecommended --metric acceptance.recommendations.tempo_25min=/tempoRecommended
sense --metric compare.trend.duration.max=/trendMaxSeconds@s
sense --metric compare.ab.duration.max=/abMaxSeconds@s
sense --label trials=10 --metric ab.random_split.no_change_trials=/abRandomSplitNoChangeTrials
sense --metric derived.files_without_algorithm_version=/derivedFilesWithoutVersion
sense --metric ingest.fields.dropped=/ingestFieldsDropped
sense --metric load.model_change.run_files_read=/loadModelChangeRunFilesRead
sense --metric cache.repeat.run_files_read=/cachedResultRunFilesRead --metric context.change.run_files_read=/contextChangeRunFilesRead
# Detection does only what changed; the reading worker keeps the runs it read (from a review of repeated work).
sense --metric blocks.unchanged.run_files_read=/blocksUnchangedRunFilesRead --metric blocks.new_shoes.run_files_read=/blocksNewShoesRunFilesRead \
  --metric blocks.differing_from_scratch=/blocksDifferingFromScratch --metric import.empty.run_files_read=/emptyImportRunFilesRead
sense --metric worker.kept_run_file.reads_again=/keptRunFileReadsAgain
# ADR "Foot pod judged by straight GPS stretches": a pod's run, corrected, as long as its straight GPS stretches.
sense --metric footpod.corrected.residual=/podResidualPercent@%
# ADR "OLAP over flat facts": the dimensions are read and written through the registry alone.
sense --metric dimensions.outside_registry=/dimensionsOutsideRegistry
# ADRs "Logic shared by the app and the MCP server" and "Agent's changes at once, with undo".
sense --metric core.app_and_server.files_differing=/appAndServerFilesDiffering
sense --metric mcp.undo.files_differing=/undoFilesDiffering --metric mcp.undo.changes_undone=/undoneChanges
sense --metric import.repeat.records_added=/repeatRecordsAdded
sense --metric blocks.legacy_differing=/legacyBlocksDiffering --metric ui.block_words=/uiBlockWords --metric run.cross_run_reads=/runCrossRunReads
sense --label dataset=author --metric import.errors=/historicalImportErrors --metric import.runs_missing_developer_fields=/historicalRunsMissingDeveloperFields
# Acceptance criterion 3: a value the run could not compute (no pass in the period) is left unmeasured.
sense --metric acceptance.promenade.steady_passes=/promenadeSteadyPasses
sense --label dataset=author --metric compare.trend.changes_detected=/trendChangesDetected
sense --label expected=135 --metric acceptance.promenade.hr_2026_11_14.abs_error=/promenadeHrNov14AbsError@bpm 2>/dev/null || true
# End-to-end measurements (reports/measures-e2e.json, from npm run e2e).
E=reports/measures-e2e.json
if [ -f "$E" ]; then
  sensee() { radsense "$E" "$@" >/dev/null; }
  # A measure a failed end-to-end test did not record stays unmeasured; the failed test is reported.
  sensee --label origin=external --metric app.network.requests=/externalRequests 2>/dev/null || true
  sensee --label origin=other-than-map-tiles --label map=on --metric app.network.requests=/mapOnOtherRequests 2>/dev/null || true
  sensee --label impact=serious-or-critical --metric a11y.violations=/a11ySeriousViolations 2>/dev/null || true
  sensee --metric e2e.keyboard_journey.completed=/keyboardJourneyCompleted 2>/dev/null || true
  sensee --metric e2e.lcp.max=/lcpMaxMs@ms --metric e2e.cls.max=/clsMax --metric e2e.tbt.max=/tbtMaxMs@ms --metric e2e.inp.max=/inpMaxMs@ms 2>/dev/null || true
  sensee --metric e2e.cls.screens.max=/screensClsMax 2>/dev/null || true
  sensee --metric site.cls.max=/siteClsMax --metric site.lcp.max=/siteLcpMaxMs@ms --metric site.a11y.violations=/siteA11ySeriousViolations 2>/dev/null || true
  sensee --label browser=webkit --metric e2e.unsupported_browser.started=/unsupportedStarted_webkit 2>/dev/null || true
  # The library in the browser (ADR "Library in the browser"): a run added in Safari imported, where it is said.
  sensee --label browser=webkit --metric e2e.library.runs_imported=/libraryRunsImported_webkit --metric e2e.library.place_said=/libraryPlaceSaid_webkit 2>/dev/null || true
  sensee --metric build.server_routes=/buildServerRoutes --metric build.static_routes_missing=/buildStaticRoutesMissing 2>/dev/null || true
  sensee --label browser=chromium --metric e2e.supported_browser.started=/supportedStartedChromium 2>/dev/null || true
  sensee --metric performance.views.run_files_read=/performanceRunFilesRead 2>/dev/null || true
  sensee --metric layout.phone.screens_wider_than_screen=/phoneScreensWiderThanScreen 2>/dev/null || true
fi
# Test strategy (scripts/test-metrics.mjs, scripts/coverage-new.mjs, scripts/nightly.sh).
T=reports/measures-tests.json
if [ -f "$T" ]; then
  senset() { radsense "$T" "$@" >/dev/null; }
  senset --metric tests.unit.share=/unitSharePercent@% --metric tests.e2e.share=/e2eSharePercent@% \
    --metric tests.unit.over_100ms=/unitOver100ms --metric tests.unit.network_calls=/unitNetworkCalls
  senset --metric tests.failed=/vitestFailed --metric tests.skipped=/vitestSkipped
  senset --metric e2e.failed=/e2eFailed --metric e2e.skipped=/e2eSkipped 2>/dev/null || true
  senset --metric tests.duration=/testsSeconds@s 2>/dev/null || true
fi
[ -f reports/measures-coverage.json ] && radsense reports/measures-coverage.json --metric coverage.new_code=/newCodeCoveragePercent@% >/dev/null
[ -f reports/measures-nightly.json ] && radsense reports/measures-nightly.json \
  --metric tests.shuffled_runs.failed=/shuffledRunsFailed --metric tests.flaky.unquarantined=/flakyUnquarantined >/dev/null
# Languages: texts outside a translation, keys without one (tests/integration/texts.test.ts).
sense --metric i18n.texts.untranslated=/untranslatedTexts --metric i18n.translations.missing=/missingTranslations
sense --metric quarantine.overdue=/quarantineOverdue --metric quarantine.incomplete=/quarantineIncomplete
sense --metric e2e.journeys.covered=/journeysCoveredPercent@%
# Frontend stack.
sense --metric fixtures.load_errors=/fixturesLoadErrors --metric fixtures.without_expected_values=/fixturesWithoutExpectedValues
sense --metric compat.violations=/compatViolations --metric ui.other_frameworks=/otherFrameworks --metric styles.untokenized_colours=/untokenizedColours
[ -f reports/measures-js.json ] && radsense reports/measures-js.json --metric js.route.transfer.max=/scriptMaxKB@KB >/dev/null
[ -f reports/measures-eol.json ] && radsense reports/measures-eol.json --metric framework.near_eol=/frameworksNearEol >/dev/null
# The sensors the model's fitness functions name themselves (their Measure: .radical/sensors/sensors.json).
# One that could not measure says so here, and radical check judges its condition as not measured.
sensed=${METRICS_OUT:-reports/sensors}
[ -n "${METRICS_OUT:-}" ] || rm -rf "$sensed"
mkdir -p "$sensed"
sh ../../radical.sh sense run --trigger pull-request --folder ../../.radical/model --out "$sensed" || echo "metrics: a sensor could not measure"
echo "metrics recorded"
