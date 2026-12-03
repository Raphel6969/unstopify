#include <cmath>
#include <iomanip>
#include <iostream>

using namespace std;

int main() {
  int n;
  double a[10][11], temp, pivot;

  cout << "Enter number of equation :" << endl;
  cin >> n;

  if (n <= 0 || n > 10) {
    cout << "Invalid number of equation" << endl;
    return 0;
  }

  cout << "Enter coeff and constnat: \n";

  for (int i = 0; i < n; i++)
    for (int j = 0; j <= n; j++)
      cin >> a[i][j];

  for (int i = 0; i < n; i++) {
    int best = i;
    for (int k = i + 1; k < n; k++) {
      if (fabs(a[k][i]) > fabs(a[best][i])) {
        best = k;
      }
    }

    if (fabs(a[best][i]) < 1e-10) {
      cout << "No unique soln\n";
      return 0;
    }

    for (int j = 0; j <= n; j++) {
      temp = a[i][j];
      a[i][j] = a[best][j];
      a[best][j] = temp;
    }

    pivot = a[i][i];
    for (int j = 0; j <= n; j++) {
      a[i][j] /= pivot;
    }

    for (int k = 0; k < n; k++) {
      if (k != i) {
        temp = a[k][i];
        for (int j = 0; j <= n; j++) {
          a[k][j] -= temp * a[i][j];
        }
      }
    }
    cout << "Solution:\n";
    for (int i = 0; i < n; i++)
      cout << "x" << i + 1 << " = " << fixed << setprecision(4) << a[i][n]
           << endl;
    return 0;
  }
  return 0;
}
