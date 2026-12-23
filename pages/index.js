import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";

import { analyzeSkin, saveSkinAnalysis } from "../services/skinAnalysis";
import {
  getAnalysisImage,
  setAnalysisImage,
} from "../services/skinAnalysisSession";
import { getProductRecommendations } from "../services/productRecommendations";
import { getDisplayProducts } from "../services/productFallback";
import SkinAnalysisLoading from "../components/skin-analysis/SkinAnalysisLoading";
import PrivacyConsent from "../components/PrivacyConsent";
import ScanIntro from "../components/skin-analysis/ScanIntro";
import FaceCamera from "../components/skin-analysis/FaceCamera";
import ScanResultPreview from "../components/skin-analysis/ScanResultPreview";
import SkinQuestionnaire from "../components/skin-analysis/SkinQuestionnaire";
import SkinAnalysisResult from "../components/skin-analysis/SkinAnalysisResult";
import Welcome from "../components/Welcome";
import Login from "../components/Login";
import MotionShell from "../components/MotionShell";
import Head from "@/components/head";

const ANALYSIS_STATE_KEY = "wela-skin-analysis-state";

export default function Home() {
  const router = useRouter();
  const [step, setStep] = useState("welcome");

  const analyzing = useRef(false);
  const saveInFlight = useRef(false);
  const [analysisError, setAnalysisError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [result, setResult] = useState(null);
  const [auth, setAuth] = useState(null);
  const [consent, setConsent] = useState(null);

  const [image, setImage] = useState(null);

  const [questionnaire, setQuestionnaire] = useState({
    gender: "",
    ageRange: "",
    skinType: "",
    concerns: "",
    goal: "",
  });

  useEffect(() => {
    if (!router.isReady) return;

    if (router.query.auth === "external") {
      setStep("login");
      return;
    }

    try {
      const storedState = sessionStorage.getItem(ANALYSIS_STATE_KEY);
      if (!storedState) return;

      const parsedState = JSON.parse(storedState);
      if (!parsedState?.result) return;

      setResult(parsedState.result);
      setImage(getAnalysisImage());
      setQuestionnaire((current) => ({
        ...current,
        ...(parsedState.questionnaire || {}),
      }));
      setStep("result");
    } catch (error) {
      console.error("Unable to restore skin analysis state:", error);
      sessionStorage.removeItem(ANALYSIS_STATE_KEY);
    }
  }, [router.isReady]);

  const handleAnalysisResult = (data) => {
    setResult(data);
    setStep("result");

    if (!saveInFlight.current) {
      saveInFlight.current = true;
      setSaveError("");

      const toArray = (value) => {
        if (Array.isArray(value)) return value.filter(Boolean);
        if (typeof value !== "string") return [];
        return value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
      };

      const recommendations = Array.isArray(data?.product_recommendations)
        ? data.product_recommendations.map((product, index) => ({
            product_id: product.id || product.product_id,
            rank: index + 1,
            recommendation_reason:
              product.recommendation_reason ||
              product.recommendation_focus ||
              product.focus,
            skin_type_score: product.skin_type_score,
            concern_score: product.concern_score,
            goal_score: product.goal_score,
            name: product.name,
            brand: product.brand,
          }))
        : [];

      const persistedResult = { ...data };
      delete persistedResult.product_recommendations;

      void saveSkinAnalysis(
        {
          consent: consent
            ? {
                image_consent: consent.imageConsent,
                privacy_consent: consent.privacyConsent,
                policy_version: consent.policyVersion,
              }
            : undefined,
          session: {
            status: "completed",
            source: "skin_analysis",
            model_version: data?.model_version || null,
            inference_ms: data?.inference_ms || null,
          },
          questionnaire: {
            gender: questionnaire.gender,
            age_range: questionnaire.ageRange,
            skin_type: questionnaire.skinType,
            concerns: toArray(questionnaire.concerns),
            goals: toArray(questionnaire.goal),
          },
          result: persistedResult,
          recommendations,
        },
        auth,
      ).catch((error) => {
        console.error("Unable to save skin analysis:", error);
        setSaveError("แสดงผลแล้ว แต่ยังบันทึกข้อมูลลงระบบไม่สำเร็จ");
      });
    }

    sessionStorage.setItem(
      ANALYSIS_STATE_KEY,
      JSON.stringify({
        result: data,
        questionnaire,
      }),
    );
  };

  const handleAcceptPrivacy = (consentData) => {
    setConsent(consentData);
    setStep("scan-intro");
  };

  const handleStartWelcome = () => {
    setStep("login");
  };

  const handleGoogleSuccess = (authData) => {
    setAuth(authData);
    setStep("privacy");
  };

  const handleStartScan = () => {
    setStep("camera");
  };

  const handleImageSelected = (file) => {
    saveInFlight.current = false;
    setSaveError("");
    setAnalysisImage(file);
    setImage(file);
    setStep("scan-result");
  };

  const handleRetake = () => {
    setImage(null);
    setAnalysisImage(null);
    setAnalysisError("");
    setStep("camera");
  };

  const handleContinueQuestionnaire = () => {
    setStep("questionnaire");
  };

  const handleViewAllDetails = () => {
    sessionStorage.setItem(
      "wela-skin-analysis-details",
      JSON.stringify({ result }),
    );
    sessionStorage.setItem(
      "wela-product-recommendations",
      JSON.stringify(
        Array.isArray(result?.product_recommendations)
          ? result.product_recommendations
          : [],
      ),
    );
    router.push("/skin-analysis-details");
  };

  const handleViewAllProducts = () => {
    const recommendations = getDisplayProducts(result?.product_recommendations);
    const detectedSkinType = result?.skin_type?.class_name
      || (typeof result?.skin_type === "string" ? result.skin_type : null)
      || questionnaire.skinType;
    const skinTypeKey = String(detectedSkinType || "")
      .trim()
      .toLowerCase()
      .replace(/\s+skin$/i, "")
      .replace(/[\s-]+/g, "_");

    sessionStorage.setItem(
      "wela-product-recommendations",
      JSON.stringify(recommendations),
    );
    if (skinTypeKey) sessionStorage.setItem("wela-recommendation-skin-type", skinTypeKey);
    else sessionStorage.removeItem("wela-recommendation-skin-type");
    router.push("/recommendations");
  };

  const handleSkipQuestionnaire = async () => {
    if (analyzing.current) return;
    analyzing.current = true;
    setAnalysisError("");
    setStep("analyzing");
    try {
      const analysisResult = await analyzeSkin({ image });
      const concerns = [
        ...new Set(
          (Array.isArray(analysisResult.detections)
            ? analysisResult.detections
            : []
          )
            .map((detection) => detection.class_name)
            .filter(Boolean)
            .map((concern) =>
              String(concern).trim().toLowerCase().replace(/[\s-]+/g, "_"),
            ),
        ),
      ];
      const skinType = analysisResult.skin_type?.class_name
        ? String(analysisResult.skin_type.class_name)
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, "_")
        : null;

      const recommendationResponse = await getProductRecommendations({
        skinType,
        concerns: concerns.length ? concerns : null,
        goal: null,
      }).catch((error) => {
        console.error("Product Recommendation Error:", error);
        return { items: [] };
      });
      const productRecommendations = Array.isArray(recommendationResponse.items)
        ? recommendationResponse.items.map((product) => ({
            ...product,
            image: product.image || product.image_url,
            url: product.url || product.product_url,
            focus: product.recommendation_focus,
          }))
        : [];

      handleAnalysisResult({
        ...analysisResult,
        product_recommendations: productRecommendations,
      });
    } catch (error) {
      setAnalysisError(
        error instanceof Error && error.message
          ? error.message
          : "ส่งรูปไม่สำเร็จ กรุณาลองเลือกรูปใหม่",
      );
      setStep("scan-result");
    } finally {
      analyzing.current = false;
    }
  };

  const renderStep = () => {
    switch (step) {
    case "welcome":
      return (
        <>
          <Head />
          <Welcome onStart={handleStartWelcome} />
        </>
      );

    case "privacy":
      return (
        <>
          <Head />
          <PrivacyConsent onAccept={handleAcceptPrivacy} />
        </>
      );

    case "login":
      return (
        <>
          <Head />
          <Login onGoogleSuccess={handleGoogleSuccess} />
        </>
      );

    case "scan-intro":
      return (
        <>
          <Head />
          <ScanIntro onStart={handleStartScan} />
        </>
      );

    case "camera":
      return (
        <>
          <Head />
          <FaceCamera onImageSelected={handleImageSelected} />
        </>
      );

    case "analyzing":
      return <><Head /><SkinAnalysisLoading /></>;

    case "scan-result":
      return (
        <>
          <Head />
          {analysisError && <p role="alert" style={{ padding: 16, color: "#8A102F" }}>{analysisError}</p>}
          <ScanResultPreview
            image={image}
            onContinue={handleContinueQuestionnaire}
            onAnalyzeNow={handleSkipQuestionnaire}
            onRetake={handleRetake}
          />
        </>
      );

    case "questionnaire":
      return (
        <>
          <Head />
          <SkinQuestionnaire
            image={image}
            value={questionnaire}
            onChange={setQuestionnaire}
            onResult={handleAnalysisResult}
          />
        </>
      );

    case "result":
      return (
        <>
          <Head />
          {saveError && (
            <p role="alert" style={{ padding: 16, color: "#8A102F" }}>
              {saveError}
            </p>
          )}
          <SkinAnalysisResult
            image={image}
            result={result}
            onViewAllDetails={handleViewAllDetails}
            onViewAllProducts={handleViewAllProducts}
          />
        </>
      );

      default:
        return null;
    }
  };

  return <MotionShell sceneKey={step}>{renderStep()}</MotionShell>;
}
