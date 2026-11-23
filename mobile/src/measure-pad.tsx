import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import {
  COUNT_METHODS,
  LEVEL_PERCENTS,
  calculateStockMeasure,
  defaultSizeForMethod,
  defaultWeighKind,
  isCountMethod,
  preferredCountMethod,
  roundMeasure,
  roundStockQty,
  type CountMethod,
  type OpenedEntry,
  type WeightContainerInput,
  type WeightSnapshot,
} from "../../src/lib/stock-measure";
import { colors } from "./theme";

type MeasureItem = {
  id: string;
  name: string;
  unit: string;
  countMethod: string;
  savedMethod?: string | null;
  weighKind?: string | null;
  defaultContainerCapacity: number | null;
  defaultContainerUnit: string | null;
  defaultUnitsPerPack: number | null;
  defaultBagWeight: number | null;
  defaultBagWeightUnit: string | null;
  emptyBottleWeightG?: number | null;
  fullBottleWeightG?: number | null;
  calibrationNotes?: string | null;
  defaultTareWeightG?: number | null;
  unitPrice?: number | null;
  countedQty: number | null;
  measureQuality: string | null;
  fullCount: number | null;
  measureSize: number | null;
  measureSizeUnit: string | null;
  looseQty: number | null;
  opened: OpenedEntry[];
  weight?: WeightSnapshot | null;
};

export function MeasurePad({
  item,
  onSave,
}: {
  item: MeasureItem;
  onSave: (measurement: {
    method: string;
    quantity?: number | null;
    fullCount?: number | null;
    size?: number | null;
    sizeUnit?: string | null;
    looseQty?: number | null;
    opened?: OpenedEntry[];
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
  }) => void;
}) {
  const productMethod = preferredCountMethod(item.countMethod);
  const savedRaw = item.savedMethod ?? "";
  const savedMethod = isCountMethod(savedRaw) ? savedRaw : null;
  const preferred =
    productMethod === COUNT_METHODS.PACK ||
    productMethod === COUNT_METHODS.LIQUID ||
    productMethod === COUNT_METHODS.BULK ||
    productMethod === COUNT_METHODS.WEIGHT
      ? productMethod
      : COUNT_METHODS.DIRECT;
  const defaults = defaultSizeForMethod(preferred, item);
  const [quantity, setQuantity] = useState(
    item.countedQty !== null ? String(item.countedQty) : "",
  );
  const [fullCount, setFullCount] = useState(String(item.fullCount ?? 0));
  const [size, setSize] = useState(
    item.measureSize !== null ? String(item.measureSize) : defaults.size !== null ? String(defaults.size) : "",
  );
  const [sizeUnit, setSizeUnit] = useState(item.measureSizeUnit || defaults.sizeUnit || item.unit);
  const [loose, setLoose] = useState(String(item.looseQty ?? 0));
  const [opened, setOpened] = useState<OpenedEntry[]>(item.opened);
  const [active, setActive] = useState<CountMethod | "MANUAL">(
    item.measureQuality === "MANUAL" ? "MANUAL" : (savedMethod ?? preferred),
  );

  const method = active;
  const preview = useMemo(
    () =>
      calculateStockMeasure({
        method,
        stockUnit: item.unit,
        quantity: quantity === "" ? null : Number(quantity),
        fullCount: Number(fullCount),
        size: size === "" ? null : Number(size),
        sizeUnit,
        looseQty: Number(loose),
        opened,
      }),
    [method, item.unit, quantity, fullCount, size, sizeUnit, loose, opened],
  );

  function save() {
    if (!preview.ok) return;
    onSave({
      method,
      quantity: quantity === "" ? null : Number(quantity),
      fullCount: Number(fullCount),
      size: size === "" ? null : Number(size),
      sizeUnit,
      looseQty: Number(loose),
      opened,
    });
  }

  if (method === COUNT_METHODS.WEIGHT) {
    return (
      <View style={styles.box}>
        <MethodSwitch method={method} onChange={setActive} />
        <WeightEditor item={item} onSave={onSave} />
      </View>
    );
  }

  if (method === "MANUAL" || method === COUNT_METHODS.DIRECT) {
    return (
      <View style={styles.box}>
        <TextInput
          keyboardType="decimal-pad"
          value={quantity}
          onChangeText={setQuantity}
          onEndEditing={save}
          placeholder="0"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        {preferred !== COUNT_METHODS.DIRECT && productMethod !== COUNT_METHODS.WEIGHT ? (
          <Pressable onPress={() => setActive(preferred)}>
            <Text style={styles.link}>Use {preferred === "PACK" ? "packs" : preferred === "LIQUID" ? "levels" : "bags"}</Text>
          </Pressable>
        ) : null}
        {productMethod === COUNT_METHODS.WEIGHT ? (
          <MethodSwitch method={method} onChange={setActive} />
        ) : null}
      </View>
    );
  }

  const unitChoices = method === COUNT_METHODS.LIQUID ? ["ml", "L"] : ["g", "kg"];

  return (
    <View style={styles.box}>
      {productMethod === COUNT_METHODS.WEIGHT ? (
        <MethodSwitch method={method} onChange={setActive} />
      ) : null}
      <Text style={styles.meta}>
        {preview.ok
          ? `${roundStockQty(preview.countedQty)} ${item.unit}${preview.quality === "ESTIMATED" ? " estimated" : ""}`
          : preview.error}
      </Text>
      <View style={styles.row}>
        <Text style={styles.label}>{method === "PACK" ? "Full packs" : method === "LIQUID" ? "Full" : "Full bags"}</Text>
        <TextInput keyboardType="number-pad" value={fullCount} onChangeText={setFullCount} style={styles.input} />
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{method === "PACK" ? `Per pack (${item.unit})` : "Size"}</Text>
        <TextInput keyboardType="decimal-pad" value={size} onChangeText={setSize} style={styles.input} />
      </View>
      {method !== COUNT_METHODS.PACK ? (
        <View style={styles.row}>
          {unitChoices.map((unit) => (
            <Pressable key={unit} onPress={() => setSizeUnit(unit)} style={[styles.chip, sizeUnit === unit && styles.chipOn]}>
              <Text style={sizeUnit === unit ? styles.chipTextOn : styles.chipText}>{unit}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.row}>
          <Text style={styles.label}>Loose</Text>
          <TextInput keyboardType="decimal-pad" value={loose} onChangeText={setLoose} style={styles.input} />
        </View>
      )}
      {method !== COUNT_METHODS.PACK
        ? opened.map((entry, index) => (
            <View key={`${index}-${entry.percent}`} style={styles.opened}>
              <View style={styles.vessel}>
                <View style={[styles.fill, { height: `${entry.percent}%` }]} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.levels}>
                  {LEVEL_PERCENTS.map((level) => (
                    <Pressable
                      key={level}
                      onPress={() =>
                        setOpened((current) =>
                          current.map((row, rowIndex) =>
                            rowIndex === index ? { ...row, percent: level } : row,
                          ),
                        )
                      }
                      style={[styles.chip, entry.percent === level && styles.chipOn]}
                    >
                      <Text style={entry.percent === level ? styles.chipTextOn : styles.chipText}>{level}%</Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable onPress={() => setOpened((current) => current.filter((_, rowIndex) => rowIndex !== index))}>
                  <Text style={styles.link}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ))
        : null}
      {method !== COUNT_METHODS.PACK ? (
        <Pressable
          onPress={() => setOpened((current) => [...current, { percent: 50, capacity: null, capacityUnit: null }])}
        >
          <Text style={styles.link}>Add opened</Text>
        </Pressable>
      ) : null}
      <Text style={styles.note}>Levels are estimates, not a scale reading.</Text>
      <Pressable onPress={save} style={styles.save}>
        <Text style={styles.saveText}>Save count</Text>
      </Pressable>
      {productMethod === COUNT_METHODS.WEIGHT ? null : (
        <Pressable onPress={() => setActive("MANUAL")}>
          <Text style={styles.link}>Enter quantity instead</Text>
        </Pressable>
      )}
    </View>
  );
}

function MethodSwitch({
  method,
  onChange,
}: {
  method: string;
  onChange: (method: CountMethod | "MANUAL") => void;
}) {
  const options = [
    [COUNT_METHODS.WEIGHT, "Weigh"],
    [COUNT_METHODS.LIQUID, "Levels"],
    [COUNT_METHODS.BULK, "Bags"],
    ["MANUAL", "Quantity"],
  ] as const;
  return (
    <View style={styles.row}>
      {options.map(([value, label]) => (
        <Pressable key={value} onPress={() => onChange(value)} style={[styles.chip, method === value && styles.chipOn]}>
          <Text style={method === value ? styles.chipTextOn : styles.chipText}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function formatMl(ml: number) {
  const rounded = roundMeasure(ml);
  if (rounded >= 1000) return `${roundMeasure(rounded / 1000)} L`;
  return `${rounded} ml`;
}

function WeightEditor({
  item,
  onSave,
}: {
  item: MeasureItem;
  onSave: (measurement: {
    method: string;
    fullCount?: number | null;
    size?: number | null;
    sizeUnit?: string | null;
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
    };
  }) => void;
}) {
  const initialKind =
    item.weight?.kind === "BULK" || item.weight?.kind === "LIQUID"
      ? item.weight.kind
      : defaultWeighKind(item.unit, item.weighKind);
  const [kind, setKind] = useState<"LIQUID" | "BULK">(initialKind);
  const bulk = kind === "BULK";
  const saved = item.weight?.kind === initialKind ? item.weight : null;
  const [fullCount, setFullCount] = useState(String(saved?.fullCount ?? item.fullCount ?? 0));
  const [size, setSize] = useState(
    String((bulk ? saved?.bagWeight : saved?.capacity) ?? (bulk ? item.defaultBagWeight : item.defaultContainerCapacity) ?? ""),
  );
  const [sizeUnit, setSizeUnit] = useState(
    (bulk ? saved?.bagWeightUnit : saved?.capacityUnit) ||
      (bulk ? item.defaultBagWeightUnit : item.defaultContainerUnit) ||
      (bulk ? "kg" : "L"),
  );
  const [emptyG, setEmptyG] = useState(String(saved?.emptyWeightG ?? item.emptyBottleWeightG ?? ""));
  const [fullG, setFullG] = useState(String(saved?.fullWeightG ?? item.fullBottleWeightG ?? ""));
  const [bottles, setBottles] = useState(
    saved?.bottles.map((bottle) => String(bottle.weightG)) ?? [],
  );
  const [containers, setContainers] = useState(
    saved?.containers.map((container) => ({
      mode: container.mode,
      gross: container.grossWeightG === null ? "" : String(container.grossWeightG),
      tare: container.tareWeightG === null ? "" : String(container.tareWeightG),
      net: container.mode === "NET" ? String(container.netWeightG) : "",
    })) ?? [],
  );

  const weight = bulk
    ? {
        kind: "BULK" as const,
        containers: containers.flatMap((row): WeightContainerInput[] => {
          if (row.mode === "NET") {
            if (row.net === "") return [];
            return [{ mode: "NET", netWeightG: Number(row.net) }];
          }
          if (row.gross === "") return [];
          return [
            {
              mode: "GROSS",
              grossWeightG: Number(row.gross),
              tareWeightG: row.tare === "" ? null : Number(row.tare),
            },
          ];
        }),
      }
    : {
        kind: "LIQUID" as const,
        emptyWeightG: emptyG === "" ? null : Number(emptyG),
        fullWeightG: fullG === "" ? null : Number(fullG),
        bottles: bottles.filter((value) => value !== "").map((value) => ({ weightG: Number(value) })),
      };

  const preview = calculateStockMeasure({
    method: "WEIGHT",
    stockUnit: item.unit,
    fullCount: Number(fullCount),
    size: size === "" ? null : Number(size),
    sizeUnit,
    weight,
  });
  const bottleResults = preview.ok ? preview.weight?.bottles ?? [] : [];
  const containerResults = preview.ok ? preview.weight?.containers ?? [] : [];
  let bottleCursor = 0;
  let containerCursor = 0;

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        {(["LIQUID", "BULK"] as const).map((option) => (
          <Pressable
            key={option}
            onPress={() => {
              setKind(option);
              if (option === "BULK" && sizeUnit !== "g" && sizeUnit !== "kg") setSizeUnit("kg");
              if (option === "LIQUID" && sizeUnit !== "ml" && sizeUnit !== "L") setSizeUnit("L");
            }}
            style={[styles.chip, kind === option && styles.chipOn]}
          >
            <Text style={kind === option ? styles.chipTextOn : styles.chipText}>
              {option === "LIQUID" ? "Bottles" : "Bulk"}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>
        {bulk
          ? "Gross includes the container. Net is already tared and is not reduced again."
          : "Calculated from weight, not a measured volume. Use the same cap or pourer as the calibration."}
      </Text>
      {item.calibrationNotes && !bulk ? <Text style={styles.note}>{item.calibrationNotes}</Text> : null}
      <View style={styles.row}>
        <Text style={styles.label}>{bulk ? "Full bags" : "Full bottles"}</Text>
        <TextInput keyboardType="number-pad" value={fullCount} onChangeText={setFullCount} style={styles.input} />
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{bulk ? "Bag weight" : "Capacity"}</Text>
        <TextInput keyboardType="decimal-pad" value={size} onChangeText={setSize} style={styles.input} />
        {(bulk ? ["g", "kg"] : ["ml", "L"]).map((unit) => (
          <Pressable key={unit} onPress={() => setSizeUnit(unit)} style={[styles.chip, sizeUnit === unit && styles.chipOn]}>
            <Text style={sizeUnit === unit ? styles.chipTextOn : styles.chipText}>{unit}</Text>
          </Pressable>
        ))}
      </View>
      {bulk ? null : (
        <View style={styles.row}>
          <TextInput keyboardType="decimal-pad" value={emptyG} onChangeText={setEmptyG} placeholder="Empty g" placeholderTextColor={colors.muted} style={styles.input} />
          <TextInput keyboardType="decimal-pad" value={fullG} onChangeText={setFullG} placeholder="Full g" placeholderTextColor={colors.muted} style={styles.input} />
        </View>
      )}
      {bulk
        ? containers.map((row, index) => {
            const included = row.mode === "NET" ? row.net !== "" : row.gross !== "";
            const result = included ? containerResults[containerCursor] : null;
            if (included) containerCursor += 1;
            return (
              <View key={index} style={styles.opened}>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={styles.row}>
                    {(["GROSS", "NET"] as const).map((mode) => (
                      <Pressable
                        key={mode}
                        onPress={() =>
                          setContainers((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, mode } : entry,
                            ),
                          )
                        }
                        style={[styles.chip, row.mode === mode && styles.chipOn]}
                      >
                        <Text style={row.mode === mode ? styles.chipTextOn : styles.chipText}>{mode === "GROSS" ? "Gross" : "Net"}</Text>
                      </Pressable>
                    ))}
                    <Pressable onPress={() => setContainers((current) => current.filter((_, entryIndex) => entryIndex !== index))}>
                      <Text style={styles.link}>Remove</Text>
                    </Pressable>
                  </View>
                  {row.mode === "GROSS" ? (
                    <View style={styles.row}>
                      <TextInput
                        keyboardType="decimal-pad"
                        value={row.gross}
                        placeholder="Gross g"
                        placeholderTextColor={colors.muted}
                        onChangeText={(next) =>
                          setContainers((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, gross: next } : entry,
                            ),
                          )
                        }
                        style={styles.input}
                      />
                      <TextInput
                        keyboardType="decimal-pad"
                        value={row.tare}
                        placeholder="Empty g"
                        placeholderTextColor={colors.muted}
                        onChangeText={(next) =>
                          setContainers((current) =>
                            current.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, tare: next } : entry,
                            ),
                          )
                        }
                        style={styles.input}
                      />
                    </View>
                  ) : (
                    <TextInput
                      keyboardType="decimal-pad"
                      value={row.net}
                      placeholder="Net g"
                      placeholderTextColor={colors.muted}
                      onChangeText={(next) =>
                        setContainers((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, net: next } : entry,
                          ),
                        )
                      }
                      style={styles.input}
                    />
                  )}
                  {result ? <Text style={styles.meta}>Net {roundMeasure(result.netWeightG)} g</Text> : null}
                </View>
              </View>
            );
          })
        : bottles.map((value, index) => {
            const result = value === "" ? null : bottleResults[bottleCursor];
            if (value !== "") bottleCursor += 1;
            return (
              <View key={index} style={styles.row}>
                <TextInput
                  keyboardType="decimal-pad"
                  value={value}
                  placeholder={`Bottle ${index + 1} g`}
                  placeholderTextColor={colors.muted}
                  onChangeText={(next) =>
                    setBottles((current) => current.map((entry, entryIndex) => (entryIndex === index ? next : entry)))
                  }
                  style={styles.input}
                />
                {result ? (
                  <Text style={styles.meta}>
                    {formatMl(result.remainingMl)} · {Math.round(result.percent)}%
                  </Text>
                ) : null}
                <Pressable onPress={() => setBottles((current) => current.filter((_, entryIndex) => entryIndex !== index))}>
                  <Text style={styles.link}>Remove</Text>
                </Pressable>
              </View>
            );
          })}
      <Pressable
        onPress={() => {
          if (bulk) {
            setContainers((current) => [
              ...current,
              {
                mode: "GROSS",
                gross: "",
                tare: item.defaultTareWeightG != null ? String(item.defaultTareWeightG) : "",
                net: "",
              },
            ]);
          } else {
            setBottles((current) => [...current, ""]);
          }
        }}
      >
        <Text style={styles.link}>{bulk ? "Add container" : "Add opened bottle"}</Text>
      </Pressable>
      <Text style={styles.meta}>
        {preview.ok
          ? `${roundStockQty(preview.countedQty)} ${item.unit}${
              item.unitPrice
                ? ` · €${(Math.round(roundStockQty(preview.countedQty) * item.unitPrice * 100) / 100).toFixed(2)}`
                : ""
            } · calculated from weight`
          : preview.error}
      </Text>
      <Pressable
        onPress={() => {
          if (!preview.ok) return;
          onSave({
            method: "WEIGHT",
            fullCount: Number(fullCount),
            size: size === "" ? null : Number(size),
            sizeUnit,
            weight,
          });
        }}
        style={styles.save}
      >
        <Text style={styles.saveText}>Save count</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 8, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  label: { color: colors.muted, fontSize: 12, fontWeight: "700", width: 92 },
  input: {
    minWidth: 72,
    borderWidth: 1,
    borderColor: "rgba(58,37,31,0.15)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: colors.ink,
    fontWeight: "700",
    backgroundColor: colors.white,
  },
  meta: { color: colors.ink, fontWeight: "800" },
  note: { color: colors.clayDark, fontSize: 12 },
  link: { color: colors.teal, fontWeight: "700", fontSize: 12, paddingVertical: 4 },
  levels: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.sand,
  },
  chipOn: { backgroundColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  chipTextOn: { color: colors.cream, fontSize: 11, fontWeight: "700" },
  opened: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  vessel: {
    width: 28,
    height: 64,
    borderWidth: 2,
    borderColor: "rgba(58,37,31,0.25)",
    borderRadius: 8,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: colors.white,
  },
  fill: { backgroundColor: colors.clay, width: "100%" },
  save: {
    backgroundColor: colors.ink,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
  },
  saveText: { color: colors.cream, fontWeight: "800" },
});
