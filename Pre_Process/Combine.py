import pandas as pd

# Load preprocessed train and test splits
X_train_sup = pd.read_csv('./Pre_Process/X_train_sup_2.csv')
X_test_sup  = pd.read_csv('./Pre_Process/X_test_2.csv')

# Combine them back in original order
X_full_sup = pd.concat([X_train_sup, X_test_sup], axis=0, ignore_index=True)

# Save for later use
X_full_sup.to_csv('./Pre_Process/X_full_sup_2.csv', index=False)
