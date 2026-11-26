import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useRoute, type RouteProp } from "@react-navigation/native";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";

import { ApiError, api, money, qty } from "../api";
import { useAuth } from "../auth";
import type { RootStackParamList } from "../navigation";
import { colors } from "../theme";
import type { WeightSnapshot } from "../../../src/lib/stock-measure";
import { MeasurePad } from "../measure-pad";
import { Badge, Eyebrow, PrimaryButton, ProductThumb, ProgressRing } from "../ui";

type Opened = { percent: number; capacity?: number | null; capacityUnit?: string | null };

type Item = {
  id: string;
  name: string;
  sku: string;
  unit: string;
  onRecord: number;
  expectedQty?: number | null;
  varianceQty?: number | null;
  reconciliationStatus?: string | null;
  financialVariance?: number | null;
  breakdown?: {
    openingQty?: number | null;
    deliveries?: number;
    salesConsumption?: number;
    salesConsumptionReversal?: number;
    wastage?: number;
    transferIn?: number;
    transferOut?: number;
    historyComplete?: boolean;
  } | null;
  investigationReason?: string | null;
  investigationNote?: string | null;
  unitPrice: number;
  lineId: string | null;
  countedQty: number | null;
  imageUrl: string | null;
  countMethod?: string;
  countMethodLabel?: string;
  defaultContainerCapacity?: number | null;
  defaultContainerUnit?: string | null;
  defaultUnitsPerPack?: number | null;
  defaultBagWeight?: number | null;
  defaultBagWeightUnit?: string | null;
  savedMethod?: string | null;
  weighKind?: string | null;
  emptyBottleWeightG?: number | null;
  fullBottleWeightG?: number | null;
  calibrationNotes?: string | null;
  defaultTareWeightG?: number | null;
  weight?: WeightSnapshot | null;
  measureQuality?: string | null;
  qualityLabel?: string | null;
  fullCount?: number | null;
  measureSize?: number | null;
  measureSizeUnit?: string | null;
  looseQty?: number | null;
  opened?: Opened[];
  variance?: { difference: number; valueDifference: number; significant: boolean } | null;
};

type Category = { id: string; name: string; items: Item[] };

type Detail = {
  id: string;
  reference: string;
  areaLabel: string;
  isDraft: boolean;
  outletName: string;
  countedBy: string;
  canEditPrices: boolean;
  totalValue: number;
  progress: { counted: number; total: number };
  categories: Category[];
  counted: {
    id: string;
    lineId: string;
    name: string;
    category: string;
    categoryId: string;
    countedQty: number;
    unit: string;
    unitPrice: number;
    imageUrl: string | null;
    onRecord?: number;
    qualityLabel?: string | null;
    countMethod?: string | null;
    variance?: { difference: number; valueDifference: number; significant: boolean } | null;
  }[];
  photos: {
    id: string;
    url: string;
    status: string;
    detectedCount: number;
    provider: string | null;
  }[];
};

export function TakeScreen() {
  const { token } = useAuth();
  const route = useRoute<RouteProp<RootStackParamList, "Take">>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const data = await api.get<Detail>(
      `/api/mobile/stock-takes/${route.params.id}`,
      token,
    );
    setDetail(data);
    setOpenId((current) => {
      if (current) return current;
      const unfinished = data.categories.find((category) =>
        category.items.some((item) => !item.lineId),
      );
      return unfinished?.id ?? data.categories[0]?.id ?? null;
    });
  }, [token, route.params.id]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  async function countItem(
    item: Item,
    value: string,
    price?: string,
    measurement?: {
      method: string;
      quantity?: number | null;
      fullCount?: number | null;
      size?: number | null;
      sizeUnit?: string | null;
      looseQty?: number | null;
      opened?: Opened[];
      weight?: {
        kind: "LIQUID" | "BULK";
        emptyWeightG?: number | null;
        fullWeightG?: number | null;
        bottles?: { weightG: number }[];
        containers?: {
          mode: "GROSS" | "NET";
          grossWeightG?: number | null;
          tareWeightG?: number | null;
          netWeightG?: number | null;
        }[];
      } | null;
    },
  ) {
    if (!token || !detail?.isDraft) return;
    const countedQty = Number(value);
    if (!measurement && (!Number.isFinite(countedQty) || value === "")) return;
    try {
      await api.post(`/api/mobile/stock-takes/${route.params.id}/count`, token, {
        itemId: item.id,
        ...(measurement ? { measurement } : { countedQty }),
        ...(detail.canEditPrices && price
          ? { unitPrice: Number(price) }
          : {}),
      });
      await load();
    } catch (caught) {
      Alert.alert("Could not save", caught instanceof ApiError ? caught.message : "");
    }
  }

  async function uncount(item: Item) {
    if (!token || !item.lineId) return;
    await api.del(`/api/mobile/stock-takes/${route.params.id}/count`, token, {
      lineId: item.lineId,
    });
    await load();
  }

  async function pickPhoto(fromCamera: boolean) {
    if (!token || !detail?.isDraft) return;
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow camera or photos to count from a shelf picture.");
      return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.7, mediaTypes: ["images"] });
    if (result.canceled || !result.assets[0]) return;

    setPhotoBusy(true);
    try {
      const asset = result.assets[0];
      const form = new FormData();
      form.append("photo", {
        uri: asset.uri,
        name: asset.fileName || "shelf.jpg",
        type: asset.mimeType || "image/jpeg",
      } as unknown as Blob);
      const analysis = await api.upload<{
        detected: number;
        matched: number;
        unmatched: number;
        simulated?: boolean;
      }>(`/api/stock-takes/${route.params.id}/photos`, token, form);
      await load();
      Alert.alert(
        analysis.simulated ? "Photo read (simulated)" : "Photo read",
        `${analysis.matched} matched, ${analysis.unmatched} need a look on the website.`,
      );
    } catch (caught) {
      Alert.alert("Photo failed", caught instanceof ApiError ? caught.message : "");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function downloadCsv() {
    if (!token || !detail) return;
    try {
      const csv = await api.downloadText(
        `/api/stock-takes/${detail.id}/export`,
        token,
      );
      const path = `${FileSystem.cacheDirectory}${detail.reference.replaceAll(" ", "-")}.csv`;
      await FileSystem.writeAsStringAsync(path, csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, {
          mimeType: "text/csv",
          UTI: "public.comma-separated-values-text",
          dialogTitle: detail.reference,
        });
      } else {
        Alert.alert("Saved", path);
      }
    } catch (caught) {
      Alert.alert("Could not export", caught instanceof ApiError ? caught.message : "");
    }
  }

  async function submit() {
    if (!token) return;
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setPending(true);
    try {
      await api.post(`/api/mobile/stock-takes/${route.params.id}/submit`, token, {
        note,
      });
      await load();
      setConfirm(false);
      Alert.alert("Filed", "Live stock was updated from this count.");
    } catch (caught) {
      Alert.alert("Could not submit", caught instanceof ApiError ? caught.message : "");
    } finally {
      setPending(false);
    }
  }

  if (!detail) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.clay} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Eyebrow>{detail.areaLabel} · {detail.outletName}</Eyebrow>
          <Text style={styles.title}>{detail.reference}</Text>
          <Text style={styles.copy}>
            Counted by {detail.countedBy} · {detail.progress.counted} of{" "}
            {detail.progress.total} · {money(detail.totalValue)}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <Badge tone={detail.isDraft ? "draft" : "filed"}>
              {detail.isDraft ? "Draft" : "Submitted"}
            </Badge>
            <Badge tone="sage">{detail.areaLabel}</Badge>
          </View>
        </View>
        <ProgressRing counted={detail.progress.counted} total={detail.progress.total} />
      </View>

      {detail.categories.map((category) => {
        const counted = category.items.filter((item) => item.lineId).length;
        const open = openId === category.id;
        const done = counted === category.items.length && counted > 0;
        return (
          <View key={category.id} style={styles.section}>
            <Pressable
              onPress={() => setOpenId(open ? null : category.id)}
              style={styles.sectionHead}
            >
              <View>
                <Text style={styles.sectionTitle}>{category.name}</Text>
                <Text style={styles.copy}>
                  {counted} of {category.items.length} counted
                </Text>
              </View>
              {done ? <Badge tone="filed">Done</Badge> : <Text style={styles.chevron}>{open ? "−" : "+"}</Text>}
            </Pressable>
            {open
              ? category.items.map((item) => (
                  <ItemRow
                    key={`${item.id}-${item.lineId ?? "new"}-${item.countedQty ?? ""}`}
                    item={item}
                    editable={detail.isDraft}
                    canEditPrices={detail.canEditPrices}
                    onCount={countItem}
                    onUncount={uncount}
                  />
                ))
              : null}
          </View>
        );
      })}

      {detail.isDraft ? (
        <View style={styles.card}>
          <Eyebrow>Optional photo</Eyebrow>
          <Text style={styles.copy}>
            Photograph a shelf and we will try to fill counts. You can still type every line.
          </Text>
          <View style={styles.photoActions}>
            <Pressable
              style={styles.secondary}
              onPress={() => pickPhoto(true)}
              disabled={photoBusy}
            >
              <Text style={styles.secondaryText}>{photoBusy ? "Reading…" : "Camera"}</Text>
            </Pressable>
            <Pressable
              style={styles.secondary}
              onPress={() => pickPhoto(false)}
              disabled={photoBusy}
            >
              <Text style={styles.secondaryText}>Library</Text>
            </Pressable>
          </View>
          {detail.photos.map((photo) => (
            <Text key={photo.id} style={styles.copy}>
              {photo.status} · {photo.detectedCount} detected
              {photo.provider ? ` · ${photo.provider}` : ""}
            </Text>
          ))}
        </View>
      ) : null}

      {detail.counted.length > 0 ? (
        <View style={styles.countedBox}>
          <Eyebrow>Counted this session</Eyebrow>
          {detail.counted.map((item) => (
            <Pressable
              key={item.id}
              style={styles.countedRow}
              onPress={() => setOpenId(item.categoryId)}
            >
              <View style={styles.check} />
              <ProductThumb uri={item.imageUrl} name={item.name} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.copy}>
                  {item.category} · {qty(item.countedQty)} {item.unit}
                </Text>
              </View>
              <Text style={styles.itemName}>
                {money(item.countedQty * item.unitPrice)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {detail.isDraft ? (
        <View style={styles.submitBox}>
          {detail.counted.some((row) => row.variance && row.variance.difference !== 0) ? (
            <View style={styles.card}>
              <Text style={styles.itemName}>Variance review</Text>
              <Text style={styles.copy}>
                Differences from the quantity on record. Sales are not deducted yet, so this is not wastage.
              </Text>
              {detail.counted
                .filter((row) => row.variance && row.variance.difference !== 0)
                .map((row) => (
                  <Text
                    key={row.lineId}
                    style={[styles.copy, row.variance?.significant && { color: colors.clayDark, fontWeight: "700" }]}
                  >
                    {row.name}: on record {qty(row.onRecord ?? 0)} → {qty(row.countedQty)} {row.unit}
                    {row.qualityLabel ? ` · ${row.qualityLabel}` : ""}
                    {row.variance ? ` · ${money(row.variance.valueDifference)}` : ""}
                  </Text>
                ))}
            </View>
          ) : null}
          <TextInput
            placeholder="Note for the next person"
            placeholderTextColor={colors.muted}
            value={note}
            onChangeText={setNote}
            style={styles.note}
            multiline
          />
          <PrimaryButton
            label={
              pending
                ? "Submitting…"
                : confirm
                  ? "Yes, update live stock"
                  : "Submit stock take"
            }
            onPress={submit}
            disabled={pending || detail.counted.length === 0}
          />
          {confirm ? (
            <Text style={styles.copy}>
              This writes the counted quantities to live inventory.
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={{ marginTop: 12 }}>
          <PrimaryButton label="Download spreadsheet" onPress={downloadCsv} />
        </View>
      )}
    </ScrollView>
  );
}

function ItemRow({
  item,
  editable,
  canEditPrices,
  onCount,
  onUncount,
}: {
  item: Item;
  editable: boolean;
  canEditPrices: boolean;
  onCount: (
    item: Item,
    value: string,
    price?: string,
    measurement?: {
      method: string;
      quantity?: number | null;
      fullCount?: number | null;
      size?: number | null;
      sizeUnit?: string | null;
      looseQty?: number | null;
      opened?: Opened[];
      weight?: {
        kind: "LIQUID" | "BULK";
        emptyWeightG?: number | null;
        fullWeightG?: number | null;
        bottles?: { weightG: number }[];
        containers?: {
          mode: "GROSS" | "NET";
          grossWeightG?: number | null;
          tareWeightG?: number | null;
          netWeightG?: number | null;
        }[];
      } | null;
    },
  ) => void;
  onUncount: (item: Item) => void;
}) {
  const [value, setValue] = useState(
    item.countedQty !== null ? String(item.countedQty) : "",
  );
  const [price, setPrice] = useState(String(item.unitPrice));
  const counted = item.lineId !== null;
  const [showBreakdown, setShowBreakdown] = useState(false);
  const variance =
    item.varianceQty ??
    item.variance?.difference ??
    (item.countedQty !== null
      ? item.countedQty - (item.expectedQty ?? item.onRecord)
      : null);
  const structured =
    item.countMethod === "PACK" ||
    item.countMethod === "LIQUID" ||
    item.countMethod === "BULK" ||
    item.countMethod === "WEIGH";

  return (
    <View style={[styles.item, item.variance?.significant && { backgroundColor: "#f8efe4" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable
          onPress={() => (counted && editable ? onUncount(item) : undefined)}
          style={[styles.bubble, counted && styles.bubbleOn]}
        />
        <ProductThumb uri={item.imageUrl} name={item.name} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={styles.itemName}>{item.name}</Text>
          <Text style={styles.copy}>
            {item.countMethodLabel ? `${item.countMethodLabel} · ` : ""}
            expected {qty(item.expectedQty ?? item.onRecord)} {item.unit}
            {" · counted "}
            {item.countedQty !== null ? qty(item.countedQty) : "—"}
            {variance !== null && variance !== 0
              ? ` · var ${variance > 0 ? "+" : ""}${qty(variance)}`
              : ""}
            {item.qualityLabel ? ` · ${item.qualityLabel}` : ""}
          </Text>
          {counted ? (
            <Pressable onPress={() => setShowBreakdown((v) => !v)}>
              <Text style={[styles.copy, { color: colors.clayDark, marginTop: 4 }]}>
                {showBreakdown ? "Hide stock breakdown" : "Stock breakdown"}
              </Text>
            </Pressable>
          ) : null}
          {showBreakdown && item.breakdown ? (
            <Text style={[styles.copy, { marginTop: 4 }]}>
              Opening {qty(item.breakdown.openingQty ?? 0)}
              {" · +del "}
              {qty(item.breakdown.deliveries ?? 0)}
              {" · sales "}
              {qty(item.breakdown.salesConsumption ?? 0)}
              {" · rev "}
              {qty(item.breakdown.salesConsumptionReversal ?? 0)}
              {" · waste "}
              {qty(item.breakdown.wastage ?? 0)}
              {item.breakdown.historyComplete === false
                ? " · history incomplete"
                : ""}
              {item.investigationNote
                ? ` · note: ${item.investigationNote}`
                : ""}
            </Text>
          ) : null}
        </View>
        {!editable || structured ? (
          <Text style={styles.itemName}>
            {item.countedQty !== null ? qty(item.countedQty) : "—"}
          </Text>
        ) : null}
      </View>
      {editable && structured ? (
        <MeasurePad
          item={{
            id: item.id,
            name: item.name,
            unit: item.unit,
            countMethod: item.countMethod || "DIRECT",
            savedMethod: item.savedMethod,
            weighKind: item.weighKind,
            defaultContainerCapacity: item.defaultContainerCapacity ?? null,
            defaultContainerUnit: item.defaultContainerUnit ?? null,
            defaultUnitsPerPack: item.defaultUnitsPerPack ?? null,
            defaultBagWeight: item.defaultBagWeight ?? null,
            defaultBagWeightUnit: item.defaultBagWeightUnit ?? null,
            emptyBottleWeightG: item.emptyBottleWeightG,
            fullBottleWeightG: item.fullBottleWeightG,
            calibrationNotes: item.calibrationNotes,
            defaultTareWeightG: item.defaultTareWeightG,
            unitPrice: item.unitPrice,
            countedQty: item.countedQty,
            measureQuality: item.measureQuality ?? null,
            fullCount: item.fullCount ?? null,
            measureSize: item.measureSize ?? null,
            measureSizeUnit: item.measureSizeUnit ?? null,
            looseQty: item.looseQty ?? null,
            opened: item.opened ?? [],
            weight: item.weight,
          }}
          onSave={(measurement) => onCount(item, "", price, measurement)}
        />
      ) : null}
      {editable && !structured ? (
        <View style={{ marginTop: 8, alignItems: "flex-end" }}>
          <TextInput
            keyboardType="decimal-pad"
            value={value}
            onChangeText={setValue}
            onEndEditing={() => onCount(item, value, price)}
            placeholder="0"
            placeholderTextColor={colors.muted}
            style={styles.qty}
          />
          {canEditPrices ? (
            <TextInput
              keyboardType="decimal-pad"
              value={price}
              onChangeText={setPrice}
              onEndEditing={() => onCount(item, value, price)}
              style={[styles.qty, { marginTop: 6 }]}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", gap: 12, alignItems: "center" },
  title: { color: colors.ink, fontSize: 26, fontWeight: "800", marginTop: 4 },
  copy: { color: colors.muted, fontSize: 13, marginTop: 4 },
  section: {
    backgroundColor: colors.white,
    borderRadius: 22,
    marginTop: 14,
    overflow: "hidden",
  },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: "800" },
  chevron: { color: colors.muted, fontSize: 22, fontWeight: "700" },
  item: {
    gap: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(58,37,31,0.08)",
  },
  bubble: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "rgba(58,37,31,0.25)",
    backgroundColor: colors.white,
  },
  bubbleOn: { backgroundColor: colors.ok, borderColor: colors.ok },
  itemName: { color: colors.ink, fontWeight: "700" },
  qty: {
    width: 72,
    borderWidth: 1,
    borderColor: "rgba(58,37,31,0.15)",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    textAlign: "right",
    color: colors.ink,
    fontWeight: "700",
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 22,
    padding: 16,
    marginTop: 16,
  },
  photoActions: { flexDirection: "row", gap: 10, marginTop: 12 },
  secondary: {
    flex: 1,
    borderWidth: 1,
    borderColor: "rgba(58,37,31,0.15)",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryText: { color: colors.ink, fontWeight: "800" },
  countedBox: {
    backgroundColor: colors.white,
    borderRadius: 22,
    padding: 16,
    marginTop: 18,
    maxHeight: 360,
  },
  countedRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  check: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.ok,
  },
  submitBox: { marginTop: 18, gap: 12 },
  note: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 12,
    minHeight: 72,
    color: colors.ink,
  },
});
