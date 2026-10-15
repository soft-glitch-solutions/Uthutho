import { ReplitConnectors } from "@replit/connectors-sdk";

const PROJECT_ID = process.env.REVENUECAT_PROJECT_ID;
const IOS_BUNDLE_ID = "com.softglitch.uthutho";
const ANDROID_PACKAGE_NAME = "com.softglitch.uthutho";
const IOS_PRODUCT_ID = "com.softglitch.uthutho.adfree.monthly";
const ANDROID_PRODUCT_ID = "uthutho_adfree:monthly";
const ENTITLEMENT_KEY = "ad_free";
const OFFERING_KEY = "default";
const PACKAGE_KEY = "$rc_monthly";

if (!PROJECT_ID) {
  throw new Error("REVENUECAT_PROJECT_ID is not configured.");
}

const connectors = new ReplitConnectors();

async function request(method, path, body) {
  const response = await connectors.proxy("revenuecat", path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    throw new Error(
      `RevenueCat ${method} ${path} failed (${response.status}): ${data.error?.message || data.message || text}`,
    );
  }

  return data;
}

async function ensureApp(type, name, storeConfig, matches) {
  const { items = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/apps?limit=100`,
  );
  const existing = items.find(matches);
  if (existing) return existing;

  return request("POST", `/v2/projects/${PROJECT_ID}/apps`, {
    name,
    type,
    [type === "app_store" ? "app_store" : "play_store"]: storeConfig,
  });
}

async function ensureProduct(appId, storeIdentifier, displayName) {
  const { items = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/products?limit=100`,
  );
  const existing = items.find(
    (product) =>
      product.app_id === appId &&
      product.store_identifier === storeIdentifier,
  );
  if (existing) return existing;

  return request("POST", `/v2/projects/${PROJECT_ID}/products`, {
    app_id: appId,
    store_identifier: storeIdentifier,
    type: "subscription",
    display_name: displayName,
  });
}

async function run() {
  const iosApp = await ensureApp(
    "app_store",
    "Uthutho iOS",
    { bundle_id: IOS_BUNDLE_ID },
    (app) =>
      app.type === "app_store" &&
      app.app_store?.bundle_id === IOS_BUNDLE_ID,
  );
  const androidApp = await ensureApp(
    "play_store",
    "Uthutho Android",
    { package_name: ANDROID_PACKAGE_NAME },
    (app) =>
      app.type === "play_store" &&
      app.play_store?.package_name === ANDROID_PACKAGE_NAME,
  );

  const iosProduct = await ensureProduct(
    iosApp.id,
    IOS_PRODUCT_ID,
    "Uthutho Ad-Free Monthly",
  );
  const androidProduct = await ensureProduct(
    androidApp.id,
    ANDROID_PRODUCT_ID,
    "Uthutho Ad-Free Monthly",
  );

  const { items: entitlements = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/entitlements?limit=100`,
  );
  let entitlement = entitlements.find(
    (item) => item.lookup_key === ENTITLEMENT_KEY,
  );
  if (!entitlement) {
    entitlement = await request(
      "POST",
      `/v2/projects/${PROJECT_ID}/entitlements`,
      { lookup_key: ENTITLEMENT_KEY, display_name: "Ad-Free" },
    );
  }

  const { items: linkedProducts = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/entitlements/${entitlement.id}/products?limit=100`,
  );
  const linkedProductIds = new Set(
    linkedProducts.map((product) => product.id || product.product_id),
  );
  const productsToAttach = [iosProduct.id, androidProduct.id].filter(
    (id) => !linkedProductIds.has(id),
  );
  if (productsToAttach.length) {
    await request(
      "POST",
      `/v2/projects/${PROJECT_ID}/entitlements/${entitlement.id}/actions/attach_products`,
      { product_ids: productsToAttach },
    );
  }

  const { items: offerings = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/offerings?limit=100`,
  );
  let offering = offerings.find(
    (item) => item.lookup_key === OFFERING_KEY,
  );
  if (!offering) {
    offering = await request(
      "POST",
      `/v2/projects/${PROJECT_ID}/offerings`,
      { lookup_key: OFFERING_KEY, display_name: "Ad-Free Membership" },
    );
  }
  if (!offering.is_current) {
    offering = await request(
      "POST",
      `/v2/projects/${PROJECT_ID}/offerings/${offering.id}`,
      { is_current: true },
    );
  }

  const { items: packages = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/offerings/${offering.id}/packages?limit=100`,
  );
  let monthlyPackage = packages.find(
    (item) => item.lookup_key === PACKAGE_KEY,
  );
  if (!monthlyPackage) {
    monthlyPackage = await request(
      "POST",
      `/v2/projects/${PROJECT_ID}/offerings/${offering.id}/packages`,
      {
        lookup_key: PACKAGE_KEY,
        display_name: "Monthly Ad-Free",
        position: 1,
      },
    );
  }

  const { items: packageProducts = [] } = await request(
    "GET",
    `/v2/projects/${PROJECT_ID}/packages/${monthlyPackage.id}/products?limit=100`,
  );
  const packagedProductIds = new Set(
    packageProducts.map((product) => product.id || product.product_id),
  );
  const productsToPackage = [iosProduct.id, androidProduct.id].filter(
    (id) => !packagedProductIds.has(id),
  );
  if (productsToPackage.length) {
    await request(
      "POST",
      `/v2/projects/${PROJECT_ID}/packages/${monthlyPackage.id}/actions/attach_products`,
      {
        products: productsToPackage.map((product_id) => ({
          product_id,
          eligibility_criteria: "all",
        })),
      },
    );
  }

  console.log(
    JSON.stringify({
      projectId: PROJECT_ID,
      iosAppId: iosApp.id,
      androidAppId: androidApp.id,
      iosProductId: iosProduct.id,
      androidProductId: androidProduct.id,
      entitlementId: entitlement.id,
      entitlementKey: ENTITLEMENT_KEY,
      offeringId: offering.id,
      packageId: monthlyPackage.id,
      packageKey: PACKAGE_KEY,
      note:
        "Set the iOS and Google Play store products to USD $1/month before launch. Test Store setup is managed in the RevenueCat dashboard.",
    }),
  );
}

run().catch((error) => {
  console.error("RevenueCat setup failed:", error.message);
  process.exitCode = 1;
});
