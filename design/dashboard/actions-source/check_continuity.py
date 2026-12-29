import sys
from pathlib import Path

from playwright.sync_api import sync_playwright  # ty: ignore[unresolved-import]

root = Path(__file__).resolve().parent.parent
with sync_playwright() as api:
    browser = api.chromium.launch()
    page = browser.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:440]))
    page.goto((root / "dashboard-actions.html").as_uri())
    f = page.frames[1]

    def scene(s):
        page.select_option("#scene", s)
        if errors:
            raise RuntimeError(errors)

    def click(a):
        f.locator('[data-do="' + a + '"]:visible').last.click()
        if errors:
            raise RuntimeError(errors)

    def seen(s):
        if s not in f.inner_text("body"):
            raise AssertionError((s, f.inner_text("body")[-350:]))

    def confirm():
        f.click("#confirm")

    def capture(name):
        page.screenshot(path=root / "actions-preview" / (name + "-" + str(page.viewport_size["width"]) + ".png"))

    if "scan" in sys.argv:
        print(errors, flush=True)
        for w in [1280, 390, 320]:
            page.set_viewport_size({"width": w, "height": 900})
            for s in f.evaluate("Object.keys(uxScenes)"):
                page.select_option("#scene", s)
                page.wait_for_timeout(36)
                if errors:
                    raise AssertionError((w, s, errors[:1]))
                if not f.evaluate("document.documentElement.scrollWidth<=innerWidth"):
                    raise AssertionError((w, s))
                if (
                    "capture" in sys.argv
                    and w != 320
                    and s
                    in [
                        "profileRun",
                        "handVersion",
                        "reviewList",
                        "topicList",
                        "sourceGroups",
                        "runList",
                        "tagReview",
                        "sourceBlocked",
                        "promptEdit",
                        "handList",
                        "noteState",
                        "usagePeriod",
                        "bridgeSession",
                        "diagnosticIssue",
                    ]
                ):
                    capture(s)
            print(w, "done", flush=True)
    else:
        scene("handList")
        click("ux:next:handoff")
        click("ux:read:handoff:3")
        seen("核对异步通知")
        f.click("[data-return]")
        f.wait_for_selector('[data-do="ux:read:handoff:3"]')
        scene("handVersion")
        with page.expect_download() as dl:
            click("ux:download")
        if dl.value.suggested_filename != "handoff-r1.md":
            raise AssertionError(dl.value.suggested_filename)
        click("ux:restore:handoff")
        f.fill("#ux-why", "Restore")
        confirm()
        seen("修订 3")
        scene("topicList")
        f.fill("#ux-topicQuery", "灰度")
        click("ux:filter:topicQuery")
        click("ux:read:topic:2")
        seen("灰度回放")
        scene("promptConflict")
        f.fill("#ux-body", "Check")
        confirm()
        seen("你的草稿")
        click("ux:prompt")
        if f.input_value("#ux-body") != "Check":
            raise AssertionError(f.input_value("#ux-body"))
        confirm()
        seen("修订 5")
        scene("profileRun")
        click("ux:generateProfile")
        confirm()
        click("ux:change:profile")
        click("ux:approve")
        confirm()
        click("ux:version:profile:3")
        seen("当前修订 3")
        scene("draftChange")
        f.fill("#ux-title", "New check")
        confirm()
        seen("候选 v2")
        seen("New check")
        scene("editConflict")
        confirm()
        seen("你的草稿")
        click("ux:edit")
        confirm()
        seen("候选 v3")
        scene("tagReview")
        click("ux:approve")
        confirm()
        seen("标签已更新")
        click("readLocal")
        seen("压测")
        scene("sourceBlocked")
        click("ux:block")
        confirm()
        seen("重试已受理")
        click("ux:progress")
        seen("等待处理")
        scene("sourceLost")
        confirm()
        seen("网关")
        scene("pluginDown")
        click("ux:plugin")
        click("ux:reloadPlugin")
        if f.locator("#main iframe").count() != 1:
            raise AssertionError(f.locator("#main iframe").count())
        scene("bridgeSession")
        click("ux:launch")
        seen("订单服务")
        scene("deployDeep")
        click("enterToken")
        seen("交接详情")
        scene("entryPaged")
        click("ux:next:space")
        seen("第 2 页")
        scene("usagePeriod")
        f.select_option("#ux-range", index=0)
        seen("今天")
        scene("langSettings")
        f.select_option("#ux-language", index=1)
        confirm()
        seen("Overview")
        scene("batchMore")
        click("ux:moreBatch")
        f.check("[value=batch]")
        click("directSubmit")
        seen("审核")
        scene("profileReview")
        click("ux:approve")
        confirm()
        seen("修订 3")
        scene("experienceHistory")
        click("ux:restore:experience")
        f.fill("#ux-why", "Restore")
        confirm()
        seen("修订 3")
        scene("replaceReview")
        click("approve")
        confirm()
        click("published")
        seen("修订 4")
        scene("noteState")
        seen("相同业务单号需要检查幂等键。")
        click("ux:memory:0")
        seen("幂等键")
        print("OK", errors)
