#include <cmath>
#include <iostream>

using namespace std;

int main() {
  int n;
  double x[20], y[20][20], xp, result;

  cout << "Enter number of data points :" << endl;
  cin >> n;

  if (n < 1 || n > 20) {
    cout << "Invalid number of points" << endl;
    return 0;
  }

  cout << "Enter x and y values:" << endl;
  for (int i = 0; i < n; i++) {
    cin >> x[i] >> y[i][0];
  }

  for (int j = 1; j < n; j++) {
    for (int i = 0; i < n - j; i++) {
      double denominator = x[i + j] - x[i];

      if (fabs(denominator) < 1e-12) {
        cout << "All x values must be distinct" << endl;
        return 0;
      }

      y[i][j] = (y[i + 1][j - 1] - y[i][j - 1]) / denominator;
    }
  }

  cout << "Enter the x value to interpolate: " << endl;
  cin >> xp;

  result = y[0][0];
  double product = 1;

  for (int j = 1; j < n; j++) {
    product *= (xp - x[j - 1]);
    result += y[0][j] * product;
  }

  cout << "Interpolated value: " << result << endl;
  return 0;
}
