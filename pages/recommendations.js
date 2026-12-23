import Head from "next/head";
import { useEffect, useState } from "react";

import ProductCard from "../components/ProductCard";
import styles from "../styles/Recommendations.module.css";
import { SKIN_TYPE_OPTIONS } from "../lib/routineSets";

function normalizeProducts(products) {
  return products.map((product) => ({
    ...product,
    image:
      product.image ||
      product.image_url ||
      "/images/products/unknow.png",
    url: product.url || product.product_url || "",
    price: Number(product.price) || 0,
  }));
}

function routineType(product, index) {
  const category = `${product.category || ""} ${product.name || ""}`.toLowerCase();
  if (/clean|wash|cleanser|ล้าง|ทำความสะอาด/.test(category)) return "Cleanse";
  if (/toner|โทนเนอร์/.test(category)) return "Tone";
  if (/serum|ampoule|เซรั่ม/.test(category)) return "Serum";
  if (/moistur|cream|lotion|มอยส์|ครีม/.test(category)) return "Moisturize";
  if (/sunscreen|sun screen|กันแดด/.test(category)) return "Protect";
  return ["Cleanse", "Serum", "Moisturize", "Moisturize"][index] || "Care";
}

export default function RecommendationsPage() {
  const [recommendedProducts, setRecommendedProducts] = useState(null);
  const [routineSet, setRoutineSet] = useState(null);
  const [skinType, setSkinType] = useState("");
  const [routineLoading, setRoutineLoading] = useState(true);

  useEffect(() => {
    const storedSkinType = sessionStorage.getItem("wela-recommendation-skin-type") || "";
    if (SKIN_TYPE_OPTIONS.some((option) => option.value === storedSkinType)) {
      setSkinType(storedSkinType);
      fetch(`/api/routine-sets?skin_type=${encodeURIComponent(storedSkinType)}`)
        .then((response) => response.ok ? response.json() : null)
        .then((data) => setRoutineSet(data?.routineSet || null))
        .catch((error) => console.error("Unable to load skincare routine set:", error))
        .finally(() => setRoutineLoading(false));
    } else setRoutineLoading(false);

    const loadProducts = async () => {
      try {
        const storedRecommendations = sessionStorage.getItem(
          "wela-product-recommendations",
        );
        const parsedRecommendations = storedRecommendations
          ? JSON.parse(storedRecommendations)
          : [];

        if (Array.isArray(parsedRecommendations) && parsedRecommendations.length > 0) {
          setRecommendedProducts(normalizeProducts(parsedRecommendations));
          return;
        }

        const response = await fetch("/api/products");
        if (!response.ok) {
          throw new Error(`Unable to load all products: ${response.status}`);
        }

        const data = await response.json();
        const products = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : [];

        setRecommendedProducts(normalizeProducts(products));
      } catch (error) {
        console.error("Unable to load product recommendations:", error);
        setRecommendedProducts([]);
      }
    };

    loadProducts();
  }, []);

  const skinTypeLabel = SKIN_TYPE_OPTIONS.find((option) => option.value === skinType)?.label || "";
  const formatBaht = (value) => `฿${Number(value).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

  const productGroups = (recommendedProducts || []).reduce((groups, product) => {
    const category = product.category || "Skincare";
    const existingGroup = groups.find((group) => group.category === category);

    if (existingGroup) {
      existingGroup.products.push(product);
    } else {
      groups.push({ category, title: category, products: [product] });
    }

    return groups;
  }, []);

  return (
    <>
      <Head>
        <title>Skincare Recommend | Wela</title>
        <meta
          name="description"
          content="ชุดสกินแคร์ที่เหมาะกับคุณจาก Wela"
        />
      </Head>

      <main className={styles.page}>
        <div className={styles.content}>
          <header className={styles.header}>
            <h1>Skincare Recommend</h1>
            <p>ชุดสกินแคร์ที่เหมาะกับคุณ</p>
          </header>

          <div className={styles.routineVisual}>
            {routineSet ? (
                <section className={styles.routineSetCard} aria-label="Recommended skincare routine set">
                  <div className={styles.routineBanner}>
                    <div className={styles.routineBannerCopy}>
                      <div className={styles.routineBannerEyebrow}>
                        <span>Recommend for You <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.55 4.43 1.08 6.27L12 17.15l-5.63 2.96 1.08-6.27L2.9 9.4l6.3-.9L12 2.8Z" /></svg></span>
                        <img className={styles.routineLogo} src="/images/wela.png" alt="Wela" />
                      </div>
                      <strong>Recommend<br />Routine Set</strong>
                      <small>ครบจบในเซตเดียวจากผลวิเคราะห์ผิวของคุณ</small>
                    </div>
                    <span className={styles.routineDiscount}><span>SAVE</span><strong>{Number(routineSet.discount_percent)}%</strong></span>
                  </div>
                  <div className={styles.routineOffer}>
                    <div className={styles.routineOfferHeading}>
                      <h2>Set ประกอบด้วย {(routineSet.products || []).length} ขั้นดังนี้</h2>
                    </div>
                    <div className={styles.routineItems}>
                      {(routineSet.products || []).map((product, index) => (
                        <article className={styles.routineItem} key={product.id}>
                          <img src={product.image_url || "/images/products/unknow.png"} alt={product.name} />
                          <strong>{routineType(product, index)}</strong>
                        </article>
                      ))}
                    </div>
                    <div className={styles.routinePurchase}>
                      <div className={styles.routinePrice}>
                        <span><del>{formatBaht(routineSet.set_price)}</del></span>
                        <strong>{formatBaht(routineSet.final_price)}</strong>
                      </div>
                      {(() => {
                        const productUrl = routineSet.purchase_url || routineSet.products?.[0]?.product_url;
                        const buyLabel = <><svg width="13" height="14" viewBox="0 0 13 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M8.77978 5.86133V2.86133C8.77978 2.19829 8.51638 1.5624 8.04754 1.09356C7.5787 0.62472 6.94282 0.361328 6.27978 0.361328C5.61673 0.361328 4.98085 0.62472 4.51201 1.09356C4.04317 1.5624 3.77978 2.19829 3.77978 2.86133V5.86133M11.3504 4.53266L12.1924 12.5327C12.2391 12.976 11.8924 13.3613 11.4464 13.3613H1.11311C1.00791 13.3614 0.903872 13.3394 0.807741 13.2967C0.71161 13.254 0.625541 13.1915 0.555124 13.1134C0.484707 13.0352 0.431518 12.9431 0.399011 12.8431C0.366505 12.743 0.355408 12.6373 0.366442 12.5327L1.20911 4.53266C1.22855 4.34837 1.31553 4.1778 1.45328 4.05383C1.59103 3.92987 1.76979 3.86129 1.95511 3.86133H10.6044C10.9884 3.86133 11.3104 4.15133 11.3504 4.53266ZM4.02978 5.86133C4.02978 5.92763 4.00344 5.99122 3.95655 6.03811C3.90967 6.08499 3.84608 6.11133 3.77978 6.11133C3.71347 6.11133 3.64988 6.08499 3.603 6.03811C3.55611 5.99122 3.52978 5.92763 3.52978 5.86133C3.52978 5.79502 3.55611 5.73144 3.603 5.68455C3.64988 5.63767 3.71347 5.61133 3.77978 5.61133C3.84608 5.61133 3.90967 5.63767 3.95655 5.68455C4.00344 5.73144 4.02978 5.79502 4.02978 5.86133ZM9.02978 5.86133C9.02978 5.92763 9.00344 5.99122 8.95655 6.03811C8.90967 6.08499 8.84608 6.11133 8.77978 6.11133C8.71347 6.11133 8.64988 6.08499 8.603 6.03811C8.55611 5.99122 8.52978 5.92763 8.52978 5.86133C8.52978 5.79502 8.55611 5.73144 8.603 5.68455C8.64988 5.63767 8.71347 5.61133 8.77978 5.61133C8.84608 5.61133 8.90967 5.63767 8.95655 5.68455C9.00344 5.73144 9.02978 5.79502 9.02978 5.86133Z" stroke="white" strokeWidth="0.724" strokeLinecap="round" strokeLinejoin="round" /></svg>ซื้อเลย</>;
                        return productUrl ? <a href={productUrl} target="_blank" rel="noreferrer">{buyLabel}</a> : <button type="button" disabled aria-disabled="true">{buyLabel}</button>;
                      })()}
                    </div>
                  </div>
                </section>
            ) : routineLoading ? (
              <div className={styles.routineEmpty}>กำลังโหลด Routine Set สำหรับคุณ…</div>
            ) : skinType ? (
              <div className={styles.routineEmpty}>ยังไม่มี Routine Set สำหรับ{skinTypeLabel}</div>
            ) : null}
          </div>

          <section className={styles.resultCard}>
            <strong>ผลลัพธ์ :</strong>
            <p>
              เราเห็นว่าคุณต้องการดูแลผิวให้ดูดีขึ้นเพราะส่วนล่างของใบหน้าคุณ
              <br />
              มีลักษณะจุดสิวขึ้น เมื่อผิวของคุณเริ่มมีสิวขึ้นบริเวณนี้
              <br />
              โดยเฉพาะบริเวณส่วนล่างของใบหน้าซึ่งไวต่อแรงเสียดสี
            </p>
          </section>

          {recommendedProducts === null ? (
            <p>กำลังโหลดผลิตภัณฑ์แนะนำ...</p>
          ) : productGroups.length === 0 ? (
            <p>ไม่พบผลิตภัณฑ์แนะนำจากผลวิเคราะห์นี้</p>
          ) : (
            <div className={styles.groups}>
              {productGroups.map((group) => (
                <section key={group.category} className={styles.group}>
                  <div className={styles.groupHeader}>
                    <h2>{group.title}</h2>
                    <span>{group.products.length} รายการ</span>
                  </div>

                  <div className={styles.productGrid}>
                    {group.products.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        <footer className={styles.footerVisual}>
          <img
            src="/images/skin-analysis/bottom-wave.png"
            alt=""
            aria-hidden="true"
          />
          <p>
            Your Skin Has More to Tell.
            <br />
            Let Wela help you understand it.
          </p>
        </footer>
      </main>
    </>
  );
}
